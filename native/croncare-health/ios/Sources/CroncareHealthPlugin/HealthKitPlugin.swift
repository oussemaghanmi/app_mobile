import Foundation
import Capacitor
import HealthKit
import UIKit

/// Lecture des mesures d'Apple Santé (#148, ADR-0017), même interface que Health Connect (#124) :
/// `status`, `requestAccess(types)`, `readSince(since, types)`, `openSettings`. LECTURE seulement, des types choisis
/// par la personne, après l'écran d'information de l'application. Aucune lecture en arrière-plan, aucune écriture.
/// HealthKit ne dit JAMAIS si la lecture a été refusée : un refus ressemble à « aucune donnée ». `granted` liste donc
/// les types DEMANDÉS, et l'application affiche une aide quand rien n'est lu (jamais « pas de mesure »).
@objc(HealthKitPlugin)
public class HealthKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthKitPlugin"
    public let jsName = "HealthKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSince", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private let requestedKey = "croncare.healthKit.requested"
    private static let maxSamples = 10_000

    // Types CrohnCare (codes de measurement_types) → types HealthKit lus.
    private func readTypes(_ type: String) -> [HKObjectType] {
        switch type {
        case "heart_rate": return [HKQuantityType.quantityType(forIdentifier: .heartRate)].compactMap { $0 }
        case "blood_pressure":
            // La tension est une corrélation de deux mesures : on demande la lecture des deux (documentation Apple).
            return [
                HKQuantityType.quantityType(forIdentifier: .bloodPressureSystolic),
                HKQuantityType.quantityType(forIdentifier: .bloodPressureDiastolic)
            ].compactMap { $0 }
        case "blood_glucose": return [HKQuantityType.quantityType(forIdentifier: .bloodGlucose)].compactMap { $0 }
        case "oxygen_saturation": return [HKQuantityType.quantityType(forIdentifier: .oxygenSaturation)].compactMap { $0 }
        case "body_temperature": return [HKQuantityType.quantityType(forIdentifier: .bodyTemperature)].compactMap { $0 }
        case "body_weight": return [HKQuantityType.quantityType(forIdentifier: .bodyMass)].compactMap { $0 }
        default: return []
        }
    }

    private var requested: [String] {
        get { UserDefaults.standard.stringArray(forKey: requestedKey) ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: requestedKey) }
    }

    private func statusPayload() -> [String: Any] {
        let available = HKHealthStore.isHealthDataAvailable()
        var o: [String: Any] = ["available": available, "granted": available ? requested : []]
        if !available { o["reason"] = "health_unavailable" }
        return o
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(statusPayload())
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(statusPayload()) }
        let types = (call.getArray("types") as? [String]) ?? []
        let objects = Set(types.flatMap { readTypes($0) })
        if objects.isEmpty { return call.resolve(statusPayload()) }
        store.requestAuthorization(toShare: nil, read: objects) { success, _ in
            DispatchQueue.main.async {
                if success {
                    let known = types.filter { !self.readTypes($0).isEmpty }
                    self.requested = Array(Set(self.requested + known)).sorted()
                }
                call.resolve(self.statusPayload())
            }
        }
    }

    /// Réglages de l'application : Apple ne permet pas d'ouvrir directement Santé → Accès aux données.
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                return call.reject("unavailable", "unavailable")
            }
            UIApplication.shared.open(url, options: [:]) { ok in
                ok ? call.resolve() : call.reject("unavailable", "unavailable")
            }
        }
    }

    @objc func readSince(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.reject("unavailable", "unavailable") }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        guard let sinceText = call.getString("since"),
              let since = formatter.date(from: sinceText) ?? plain.date(from: sinceText) else {
            return call.reject("invalid", "invalid")
        }
        let types = ((call.getArray("types") as? [String]) ?? []).filter { requested.contains($0) }
        let group = DispatchGroup()
        let lock = NSLock()
        var records: [[String: Any]] = []
        let append: ([[String: Any]]) -> Void = { items in
            lock.lock()
            records.append(contentsOf: items)
            lock.unlock()
        }
        let predicate = HKQuery.predicateForSamples(withStart: since, end: Date(), options: [])
        for type in types {
            group.enter()
            if type == "blood_pressure" {
                readBloodPressure(predicate: predicate) { append($0); group.leave() }
            } else if let spec = quantitySpec(type) {
                readQuantity(type: type, spec: spec, predicate: predicate) { append($0); group.leave() }
            } else {
                group.leave()
            }
        }
        group.notify(queue: .main) {
            call.resolve(["records": records])
        }
    }

    private struct QuantitySpec {
        let identifier: HKQuantityTypeIdentifier
        let unit: HKUnit
        let label: String
        let scale: Double
    }

    private func quantitySpec(_ type: String) -> QuantitySpec? {
        switch type {
        case "heart_rate":
            return QuantitySpec(identifier: .heartRate, unit: HKUnit.count().unitDivided(by: .minute()), label: "bpm", scale: 1)
        case "blood_glucose":
            // Converti par HealthKit en mmol/L (comme Health Connect) ; aucune conversion faite à la main.
            let mmolPerLiter = HKUnit.moleUnit(with: .milli, molarMass: HKUnitMolarMassBloodGlucose).unitDivided(by: .liter())
            return QuantitySpec(identifier: .bloodGlucose, unit: mmolPerLiter, label: "mmol/L", scale: 1)
        case "oxygen_saturation":
            return QuantitySpec(identifier: .oxygenSaturation, unit: .percent(), label: "%", scale: 100)
        case "body_temperature":
            return QuantitySpec(identifier: .bodyTemperature, unit: .degreeCelsius(), label: "°C", scale: 1)
        case "body_weight":
            return QuantitySpec(identifier: .bodyMass, unit: .gramUnit(with: .kilo), label: "kg", scale: 1)
        default:
            return nil
        }
    }

    private func item(_ type: String, _ sample: HKSample, _ v1: Double, _ v2: Double?, _ unit: String) -> [String: Any] {
        var o: [String: Any] = [
            "type": type,
            "id": sample.uuid.uuidString,
            "origin": sample.sourceRevision.source.bundleIdentifier,
            "time": ISO8601DateFormatter().string(from: sample.startDate),
            "value1": v1,
            "unit": unit
        ]
        if let v2 = v2 { o["value2"] = v2 }
        return o
    }

    private func readQuantity(type: String, spec: QuantitySpec, predicate: NSPredicate,
                              done: @escaping ([[String: Any]]) -> Void) {
        guard let qType = HKQuantityType.quantityType(forIdentifier: spec.identifier) else { return done([]) }
        let query = HKSampleQuery(sampleType: qType, predicate: predicate, limit: Self.maxSamples,
                                  sortDescriptors: nil) { _, samples, _ in
            // Erreur ou refus : HealthKit renvoie simplement aucun échantillon (refus indiscernable).
            let items = (samples as? [HKQuantitySample] ?? []).map { s in
                self.item(type, s, s.quantity.doubleValue(for: spec.unit) * spec.scale, nil, spec.label)
            }
            done(items)
        }
        store.execute(query)
    }

    private func readBloodPressure(predicate: NSPredicate, done: @escaping ([[String: Any]]) -> Void) {
        guard let corr = HKCorrelationType.correlationType(forIdentifier: .bloodPressure),
              let sysType = HKQuantityType.quantityType(forIdentifier: .bloodPressureSystolic),
              let diaType = HKQuantityType.quantityType(forIdentifier: .bloodPressureDiastolic) else { return done([]) }
        let mmHg = HKUnit.millimeterOfMercury()
        let query = HKSampleQuery(sampleType: corr, predicate: predicate, limit: Self.maxSamples,
                                  sortDescriptors: nil) { _, samples, _ in
            let items: [[String: Any]] = (samples as? [HKCorrelation] ?? []).compactMap { c in
                guard let sys = c.objects(for: sysType).first as? HKQuantitySample,
                      let dia = c.objects(for: diaType).first as? HKQuantitySample else { return nil }
                return self.item("blood_pressure", c, sys.quantity.doubleValue(for: mmHg),
                                 dia.quantity.doubleValue(for: mmHg), "mmHg")
            }
            done(items)
        }
        store.execute(query)
    }
}
