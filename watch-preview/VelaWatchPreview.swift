import SwiftUI

@main
struct VelaWatchPreviewApp: App {
    var body: some Scene {
        WindowGroup {
            VelaWatchFaceView()
        }
    }
}

struct VelaWatchFaceView: View {
    private let score = 72
    private let metrics = [
        WatchMetric(label: "ก้าว", value: "6.2k", goal: "8k", color: Color(red: 0.0, green: 0.76, blue: 1.0)),
        WatchMetric(label: "น้ำ", value: "5", goal: "8", color: Color(red: 0.05, green: 0.58, blue: 0.52)),
        WatchMetric(label: "นอน", value: "7.2", goal: "8h", color: Color(red: 0.69, green: 0.32, blue: 0.87)),
    ]

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                LinearGradient(
                    colors: [
                        Color.black,
                        Color(red: 0.07, green: 0.04, blue: 0.03),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
                .ignoresSafeArea()

                VStack(spacing: proxy.size.height < 190 ? 3 : 4) {
                    HStack(spacing: 4) {
                        Image(systemName: "heart.fill")
                            .font(.system(size: 10))
                            .foregroundStyle(Color.orange)
                        Text("VELA")
                            .font(.system(size: 9, weight: .bold, design: .rounded))
                            .tracking(2.2)
                            .foregroundStyle(Color.orange.opacity(0.9))
                    }

                    scoreHeart
                        .frame(width: proxy.size.width * 0.3, height: proxy.size.width * 0.3)

                    VStack(spacing: 3) {
                        ForEach(metrics) { metric in
                            MetricRow(metric: metric)
                        }
                    }

                    VStack(alignment: .leading, spacing: 2) {
                        Text("เตือนถัดไป")
                            .font(.system(size: 8, weight: .semibold, design: .rounded))
                            .foregroundStyle(Color.orange.opacity(0.92))
                        Text("ดื่มน้ำ 20:30")
                            .font(.system(size: 10, weight: .bold, design: .rounded))
                            .foregroundStyle(.white)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(Color.orange.opacity(0.18))
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke(Color.orange.opacity(0.28), lineWidth: 1)
                            )
                    )
                }
                .padding(.horizontal, 11)
                .padding(.vertical, 4)
            }
        }
    }

    private var scoreHeart: some View {
        ZStack {
            Image(systemName: "heart.fill")
                .resizable()
                .aspectRatio(contentMode: .fit)
                .foregroundStyle(
                    LinearGradient(
                        colors: [Color.orange, Color(red: 1.0, green: 0.36, blue: 0.0)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .shadow(color: Color.orange.opacity(0.42), radius: 8)
            VStack(spacing: 0) {
                Text("\(score)")
                    .font(.system(size: 20, weight: .black, design: .rounded))
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.3), radius: 2, y: 1)
                Text("คะแนน")
                    .font(.system(size: 6, weight: .bold, design: .rounded))
                    .foregroundStyle(.white.opacity(0.9))
            }
            .padding(.top, -2) // Shift up slightly to center inside the heart visually
        }
    }
}

struct WatchMetric: Identifiable {
    let id = UUID()
    let label: String
    let value: String
    let goal: String
    let color: Color
}

struct MetricRow: View {
    let metric: WatchMetric

    var body: some View {
        HStack(spacing: 6) {
            Text(metric.label)
                .font(.system(size: 9, weight: .bold, design: .rounded))
                .foregroundStyle(metric.color)
                .lineLimit(1)

            Spacer(minLength: 4)

            Text("\(metric.value)/\(metric.goal)")
                .font(.system(size: 9, weight: .heavy, design: .rounded))
                .foregroundStyle(.white.opacity(0.82))
                .lineLimit(1)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(Color.white.opacity(0.07))
        )
    }
}
