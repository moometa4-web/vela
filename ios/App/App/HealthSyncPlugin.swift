import Foundation
import Capacitor
import HealthKit

@objc(HealthSyncPlugin)
public class HealthSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthSyncPlugin"
    public let jsName = "HealthSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncDate", returnType: CAPPluginReturnPromise)
    ]

    private let healthStore = HKHealthStore()
    private let requestStampKey = "vela.healthkit.requestedAt"
    private let isoFormatter = ISO8601DateFormatter()

    private struct QuantitySummary {
        let total: Double
        let average: Double?
        let sources: Set<String>
    }

    private struct SleepSummary {
        let hours: Double
        let sources: Set<String>
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        call.resolve(statusPayload())
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Health data is not available on this device.")
            return
        }

        Task {
            do {
                try await healthStore.requestAuthorization(toShare: Set<HKSampleType>(), read: readTypes())
                let now = isoFormatter.string(from: Date())
                UserDefaults.standard.set(now, forKey: requestStampKey)
                call.resolve(statusPayload())
            } catch {
                call.reject("Could not request Apple Health access.", nil, error)
            }
        }
    }

    @objc func syncDate(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Health data is not available on this device.")
            return
        }

        let dateKey = call.getString("dateKey") ?? dateKeyString(from: Date())
        guard let range = dateRange(for: dateKey) else {
            call.reject("Invalid date requested for Health sync.")
            return
        }

        Task {
            do {
                let payload = try await syncPayload(for: dateKey, start: range.start, end: range.end)
                call.resolve(payload)
            } catch {
                call.reject("Could not sync Apple Health data.", nil, error)
            }
        }
    }

    private func statusPayload() -> [String: Any] {
        let requestedAt = UserDefaults.standard.string(forKey: requestStampKey)
        return [
            "available": HKHealthStore.isHealthDataAvailable(),
            "platform": "ios",
            "permissionRequested": requestedAt != nil,
            "permissionRequestedAt": requestedAt as Any
        ]
    }

    private func readTypes() -> Set<HKObjectType> {
        var types = Set<HKObjectType>()

        if let stepType = HKObjectType.quantityType(forIdentifier: .stepCount) {
            types.insert(stepType)
        }
        if let heartRateType = HKObjectType.quantityType(forIdentifier: .heartRate) {
            types.insert(heartRateType)
        }
        if let restingHeartRateType = HKObjectType.quantityType(forIdentifier: .restingHeartRate) {
            types.insert(restingHeartRateType)
        }
        if let activeEnergyType = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
            types.insert(activeEnergyType)
        }
        if let basalEnergyType = HKObjectType.quantityType(forIdentifier: .basalEnergyBurned) {
            types.insert(basalEnergyType)
        }
        if let bodyMassType = HKObjectType.quantityType(forIdentifier: .bodyMass) {
            types.insert(bodyMassType)
        }
        if let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            types.insert(sleepType)
        }

        types.insert(HKObjectType.workoutType())

        return types
    }

    private func syncPayload(for dateKey: String, start: Date, end: Date) async throws -> [String: Any] {
        async let stepsSummary = fetchQuantitySummary(
            identifier: .stepCount,
            unit: HKUnit.count(),
            start: start,
            end: end,
            mode: .sum
        )
        async let heartRateSummary = fetchQuantitySummary(
            identifier: .heartRate,
            unit: HKUnit.count().unitDivided(by: HKUnit.minute()),
            start: start,
            end: end,
            mode: .average
        )
        async let restingHeartRateSummary = fetchQuantitySummary(
            identifier: .restingHeartRate,
            unit: HKUnit.count().unitDivided(by: HKUnit.minute()),
            start: start,
            end: end,
            mode: .average
        )
        async let activeEnergySummary = fetchQuantitySummary(
            identifier: .activeEnergyBurned,
            unit: HKUnit.kilocalorie(),
            start: start,
            end: end,
            mode: .sum
        )
        async let basalEnergySummary = fetchQuantitySummary(
            identifier: .basalEnergyBurned,
            unit: HKUnit.kilocalorie(),
            start: start,
            end: end,
            mode: .sum
        )
        async let bodyMassSummary = fetchQuantitySummary(
            identifier: .bodyMass,
            unit: HKUnit.gramUnit(with: .kilo),
            start: start,
            end: end,
            mode: .latest
        )
        async let workoutSummary = fetchWorkoutSummary(start: start, end: end)
        async let sleepSummary = fetchSleepSummary(start: start, end: end)

        let (steps, heartRate, restingHeartRate, activeEnergy, basalEnergy, bodyMass, workouts, sleep) = try await (
            stepsSummary,
            heartRateSummary,
            restingHeartRateSummary,
            activeEnergySummary,
            basalEnergySummary,
            bodyMassSummary,
            workoutSummary,
            sleepSummary
        )

        let sourceNames = Array(
            steps.sources
                .union(heartRate.sources)
                .union(restingHeartRate.sources)
                .union(activeEnergy.sources)
                .union(basalEnergy.sources)
                .union(bodyMass.sources)
                .union(workouts.sources)
                .union(sleep.sources)
        ).sorted()

        return [
            "dateKey": dateKey,
            "syncedAt": isoFormatter.string(from: Date()),
            "steps": Int(steps.total.rounded()),
            "sleepHours": Double(round(sleep.hours * 10) / 10),
            "workoutMinutes": Int(workouts.total.rounded()),
            "activeEnergyKcal": Int(activeEnergy.total.rounded()),
            "basalEnergyKcal": Int(basalEnergy.total.rounded()),
            "bodyMassKg": bodyMass.average as Any,
            "averageHeartRate": heartRate.average as Any,
            "restingHeartRate": restingHeartRate.average as Any,
            "sourceNames": sourceNames
        ]
    }

    private enum QuantityMode {
        case sum
        case average
        case latest
    }

    private func fetchQuantitySummary(
        identifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        start: Date,
        end: Date,
        mode: QuantityMode
    ) async throws -> QuantitySummary {
        guard let quantityType = HKObjectType.quantityType(forIdentifier: identifier) else {
            return QuantitySummary(total: 0, average: nil, sources: [])
        }

        let samples = try await fetchQuantitySamples(type: quantityType, start: start, end: end)
        let values = samples.map { max(0, $0.quantity.doubleValue(for: unit)) }
        let sources = Set(samples.compactMap { $0.sourceRevision.source.name })

        switch mode {
        case .sum:
            return QuantitySummary(total: values.reduce(0, +), average: nil, sources: sources)
        case .average:
            guard !values.isEmpty else {
                return QuantitySummary(total: 0, average: nil, sources: sources)
            }
            let average = values.reduce(0, +) / Double(values.count)
            return QuantitySummary(total: 0, average: Double(round(average * 10) / 10), sources: sources)
        case .latest:
            guard let latest = samples.sorted(by: { $0.endDate > $1.endDate }).first else {
                return QuantitySummary(total: 0, average: nil, sources: sources)
            }
            let value = max(0, latest.quantity.doubleValue(for: unit))
            return QuantitySummary(total: 0, average: Double(round(value * 10) / 10), sources: sources)
        }
    }

    private func fetchWorkoutSummary(start: Date, end: Date) async throws -> QuantitySummary {
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])

        return try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: HKObjectType.workoutType(),
                predicate: predicate,
                limit: HKObjectQueryNoLimit,
                sortDescriptors: nil
            ) { _, samples, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }

                let workouts = (samples as? [HKWorkout]) ?? []
                let minutes = workouts.reduce(0.0) { partial, workout in
                    partial + max(0, workout.duration / 60)
                }
                let sources = Set(workouts.compactMap { $0.sourceRevision.source.name })

                continuation.resume(
                    returning: QuantitySummary(
                        total: Double(round(minutes)),
                        average: nil,
                        sources: sources
                    )
                )
            }

            self.healthStore.execute(query)
        }
    }

    private func fetchSleepSummary(start: Date, end: Date) async throws -> SleepSummary {
        guard let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else {
            return SleepSummary(hours: 0, sources: [])
        }

        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])

        return try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: sleepType,
                predicate: predicate,
                limit: HKObjectQueryNoLimit,
                sortDescriptors: nil
            ) { _, samples, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }

                let sleepSamples = (samples as? [HKCategorySample]) ?? []
                let asleepSamples = sleepSamples.filter { self.isAsleepCategory($0.value) }
                let intervals = asleepSamples.map { sample in
                    DateInterval(start: max(sample.startDate, start), end: min(sample.endDate, end))
                }.filter { $0.duration > 0 }

                let mergedHours = self.mergedHours(for: intervals)
                let sources = Set(asleepSamples.compactMap { $0.sourceRevision.source.name })

                continuation.resume(
                    returning: SleepSummary(
                        hours: Double(round(mergedHours * 10) / 10),
                        sources: sources
                    )
                )
            }

            self.healthStore.execute(query)
        }
    }

    private func fetchQuantitySamples(type: HKQuantityType, start: Date, end: Date) async throws -> [HKQuantitySample] {
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])

        return try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: type,
                predicate: predicate,
                limit: HKObjectQueryNoLimit,
                sortDescriptors: nil
            ) { _, samples, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }

                continuation.resume(returning: (samples as? [HKQuantitySample]) ?? [])
            }

            self.healthStore.execute(query)
        }
    }

    private func mergedHours(for intervals: [DateInterval]) -> Double {
        guard let first = intervals.sorted(by: { $0.start < $1.start }).first else { return 0 }

        var merged: [DateInterval] = [first]

        for interval in intervals.sorted(by: { $0.start < $1.start }).dropFirst() {
            guard let last = merged.last else {
                merged.append(interval)
                continue
            }

            if interval.start <= last.end {
                merged[merged.count - 1] = DateInterval(start: last.start, end: max(last.end, interval.end))
            } else {
                merged.append(interval)
            }
        }

        return merged.reduce(0.0) { partial, interval in
            partial + max(0, interval.duration / 3600)
        }
    }

    private func isAsleepCategory(_ value: Int) -> Bool {
        if value == HKCategoryValueSleepAnalysis.asleep.rawValue {
            return true
        }

        if #available(iOS 16.0, *) {
            return value == HKCategoryValueSleepAnalysis.asleepCore.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepDeep.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepREM.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue
        }

        return false
    }

    private func dateRange(for dateKey: String) -> (start: Date, end: Date)? {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"

        guard let start = formatter.date(from: dateKey) else { return nil }
        guard let end = Calendar(identifier: .gregorian).date(byAdding: .day, value: 1, to: start) else { return nil }
        return (start, end)
    }

    private func dateKeyString(from date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }
}
