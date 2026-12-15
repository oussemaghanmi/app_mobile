import Foundation
import CoreLocation
import UIKit
import UserNotifications

/// Surveillance des zones par iOS (#147, ADR-0020, ADR-0021) : régions circulaires de Core Location, 20 au plus par
/// application. Créé au lancement de l'application (AppDelegate) pour recevoir les transitions même quand iOS relance
/// l'application en arrière-plan après une sortie de zone. Envoie la transition à l'Edge Function `zone-event` avec la
/// clé de surveillance ; hors réseau, la transition est gardée et renvoyée plus tard, dans l'ordre. Aucune coordonnée
/// n'est journalisée ni envoyée.
public final class ZoneRegionMonitor: NSObject, CLLocationManagerDelegate {
    public static let shared = ZoneRegionMonitor()
    public static let maxRegions = 20

    let manager = CLLocationManager()
    private let defaults = UserDefaults.standard
    private let configKey = "croncare.zones.config"
    private let zonesKey = "croncare.zones.list"
    private let queueKey = "croncare.zones.queue"
    private let prefix = "croncare-zone-"
    private var flushing = false
    /// Rappel unique en attente d'un changement d'autorisation (demande « pendant l'utilisation » ou « toujours »).
    var onAuthorization: (() -> Void)?

    private override init() {
        super.init()
        manager.delegate = self
    }

    /// À appeler au lancement : rattache le délégué et renvoie les transitions restées en attente.
    public func activate() {
        _ = manager.delegate
        flush()
    }

    // MARK: Réglages

    var config: [String: String]? {
        get { defaults.dictionary(forKey: configKey) as? [String: String] }
        set { defaults.set(newValue, forKey: configKey) }
    }

    var isConfigured: Bool { config?["key"] != nil && config?["url"] != nil }

    var zones: [[String: Any]] {
        get { defaults.array(forKey: zonesKey) as? [[String: Any]] ?? [] }
        set { defaults.set(newValue, forKey: zonesKey) }
    }

    func clear() {
        stopAll()
        defaults.removeObject(forKey: configKey)
        defaults.removeObject(forKey: zonesKey)
        defaults.removeObject(forKey: queueKey)
    }

    // MARK: Régions

    /// Remplace les régions surveillées par CrohnCare (les plus proches d'abord, choisies par l'application).
    func register(_ list: [[String: Any]]) -> Int {
        stopAll()
        var count = 0
        for z in list.prefix(Self.maxRegions) {
            guard let id = z["id"] as? String, let lat = z["lat"] as? Double, let lng = z["lng"] as? Double,
                  let radius = z["radius"] as? Double else { continue }
            let r = CLCircularRegion(
                center: CLLocationCoordinate2D(latitude: lat, longitude: lng),
                radius: min(radius, manager.maximumRegionMonitoringDistance),
                identifier: prefix + id
            )
            r.notifyOnExit = true
            r.notifyOnEntry = true
            manager.startMonitoring(for: r)
            count += 1
        }
        zones = Array(list.prefix(Self.maxRegions))
        return count
    }

    func stopAll() {
        for r in manager.monitoredRegions where r.identifier.hasPrefix(prefix) {
            manager.stopMonitoring(for: r)
        }
    }

    public func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        handle(region, transition: "exit")
    }

    public func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        handle(region, transition: "return")
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let cb = onAuthorization
        onAuthorization = nil
        cb?()
    }

    private func handle(_ region: CLRegion, transition: String) {
        guard isConfigured, region.identifier.hasPrefix(prefix) else { return }
        let zoneId = String(region.identifier.dropFirst(prefix.count))
        enqueue(zone: zoneId, transition: transition)
        if transition == "exit" { notifyExit() }
        flush()
    }

    // MARK: Alarme locale

    private func notifyExit() {
        guard let title = config?["exitTitle"], let body = config?["exitBody"], !title.isEmpty else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let request = UNNotificationRequest(identifier: "croncare-zone-exit", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
    }

    // MARK: File d'envoi (ordre conservé, survit au redémarrage)

    private var queue: [[String: String]] {
        get { defaults.array(forKey: queueKey) as? [[String: String]] ?? [] }
        set { defaults.set(newValue, forKey: queueKey) }
    }

    private func enqueue(zone: String, transition: String) {
        var q = queue
        q.append(["zone": zone, "transition": transition])
        queue = Array(q.suffix(200))
    }

    /// Réussite (2xx) ou refus définitif (4xx sauf 408 et 429 : clé révoquée, zone désactivée) : retiré de la file.
    /// Réseau, 408, 429, 5xx : gardé pour plus tard.
    static func isFinal(status: Int) -> Bool {
        (200..<300).contains(status) || ((400..<500).contains(status) && status != 408 && status != 429)
    }

    func flush() {
        guard !flushing, let cfg = config, let url = cfg["url"], let anon = cfg["anonKey"], let key = cfg["key"],
              let first = queue.first else { return }
        flushing = true
        var task: UIBackgroundTaskIdentifier = .invalid
        task = UIApplication.shared.beginBackgroundTask(withName: "croncare-zone-event") {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
        let base = url.hasSuffix("/") ? String(url.dropLast()) : url
        guard let endpoint = URL(string: base + "/functions/v1/zone-event") else {
            flushing = false
            return
        }
        var request = URLRequest(url: endpoint, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer " + anon, forHTTPHeaderField: "Authorization")
        request.setValue(anon, forHTTPHeaderField: "apikey")
        request.httpBody = try? JSONSerialization.data(withJSONObject: [
            "key": key, "zone_id": first["zone"] ?? "", "transition": first["transition"] ?? ""
        ])
        URLSession.shared.dataTask(with: request) { _, response, error in
            DispatchQueue.main.async {
                self.flushing = false
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                if error == nil && Self.isFinal(status: status) {
                    var q = self.queue
                    if !q.isEmpty { q.removeFirst() }
                    self.queue = q
                    if !q.isEmpty { self.flush() }
                }
                if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
            }
        }.resume()
    }
}
