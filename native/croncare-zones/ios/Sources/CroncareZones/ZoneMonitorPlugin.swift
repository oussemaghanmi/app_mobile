import Foundation
import Capacitor
import CoreLocation

/// Même interface que l'extension Android `ZoneMonitor` (#119) : `status`, `requestForeground`, `requestBackground`,
/// `start`, `updateZones`, `stop`. Demande la position pendant l'utilisation, puis « Toujours » (exigée par la
/// surveillance des régions en arrière-plan), seulement après l'écran d'information de l'application.
@objc(ZoneMonitorPlugin)
public class ZoneMonitorPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZoneMonitorPlugin"
    public let jsName = "ZoneMonitor"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestForeground", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBackground", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateZones", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private var monitor: ZoneRegionMonitor { ZoneRegionMonitor.shared }

    private func statusPayload() -> [String: Any] {
        let s = monitor.manager.authorizationStatus
        return [
            "configured": monitor.isConfigured,
            "zones": monitor.zones.count,
            "foreground": s == .authorizedWhenInUse || s == .authorizedAlways,
            "background": s == .authorizedAlways
        ]
    }

    @objc func status(_ call: CAPPluginCall) {
        monitor.flush()
        call.resolve(statusPayload())
    }

    @objc func requestForeground(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.monitor.manager.authorizationStatus == .notDetermined else {
                return call.resolve(self.statusPayload())
            }
            self.monitor.onAuthorization = { call.resolve(self.statusPayload()) }
            self.monitor.manager.requestWhenInUseAuthorization()
        }
    }

    @objc func requestBackground(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let s = self.monitor.manager.authorizationStatus
            guard s == .authorizedWhenInUse else {
                if s == .authorizedAlways { return call.resolve(self.statusPayload()) }
                return call.reject("foreground_first", "foreground_first")
            }
            // iOS n'affiche la demande « Toujours » qu'une fois ; sans réponse, l'état ne change pas : on rend l'état
            // actuel après un délai pour ne pas laisser l'application attendre indéfiniment.
            var answered = false
            self.monitor.onAuthorization = {
                answered = true
                call.resolve(self.statusPayload())
            }
            self.monitor.manager.requestAlwaysAuthorization()
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
                if !answered {
                    self.monitor.onAuthorization = nil
                    call.resolve(self.statusPayload())
                }
            }
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard monitor.manager.authorizationStatus == .authorizedAlways else {
            return call.reject("permission", "permission")
        }
        guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else {
            return call.reject("unavailable", "unavailable")
        }
        guard let url = call.getString("url"), let anon = call.getString("anonKey"), let key = call.getString("key") else {
            return call.reject("invalid", "invalid")
        }
        monitor.config = [
            "url": url, "anonKey": anon, "key": key,
            "exitTitle": call.getString("exitTitle") ?? "", "exitBody": call.getString("exitBody") ?? ""
        ]
        let zones = (call.getArray("zones") as? [[String: Any]]) ?? []
        DispatchQueue.main.async {
            _ = self.monitor.register(zones)
            call.resolve(self.statusPayload())
        }
    }

    @objc func updateZones(_ call: CAPPluginCall) {
        guard monitor.isConfigured, monitor.manager.authorizationStatus == .authorizedAlways else {
            return call.resolve(statusPayload())
        }
        let zones = (call.getArray("zones") as? [[String: Any]]) ?? []
        DispatchQueue.main.async {
            _ = self.monitor.register(zones)
            call.resolve(self.statusPayload())
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.monitor.clear()
            call.resolve(self.statusPayload())
        }
    }
}
