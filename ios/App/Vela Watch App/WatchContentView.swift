import SwiftUI

struct WatchContentView: View {
    @EnvironmentObject private var store: WatchConnectivityStore

    var body: some View {
        TimelineView(.periodic(from: Date(), by: 60)) { timeline in
            GeometryReader { proxy in
                let compact = proxy.size.height < 220

                ScrollView(.vertical, showsIndicators: false) {
                    VStack(spacing: compact ? 5 : 6) {
                        WatchTopBar(connectionText: store.connectionText)

                        PhoneCoreHeart(
                            score: store.snapshot.score,
                            mood: store.snapshot.mood,
                            compact: compact
                        )
                        .frame(height: compact ? 126 : 142)

                        HStack(spacing: 6) {
                            ScorePill(title: "คะแนน", value: "\(store.snapshot.score)%", tint: .orange)
                            WaterPill(water: store.snapshot.water, action: store.addWater)
                            ScorePill(title: "Lv.", value: "\(store.snapshot.level)", tint: .white)
                            ScorePill(title: "สตรีก", value: "\(store.snapshot.streak)", tint: .green)
                        }

                        VStack(spacing: 6) {
                            InfoRow(title: "ก้าว", value: store.snapshot.steps.formatted())
                            InfoRow(title: "นอน", value: String(format: "%.1f ชม.", store.snapshot.sleepHours))
                            InfoRow(title: "ออกกำลัง", value: "\(store.snapshot.workoutMinutes) นาที")
                        }
                        .padding(10)
                        .background(Color.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .padding(.horizontal, 12)
                    .padding(.top, compact ? -24 : -44)
                    .padding(.bottom, 8)
                }
                .background(Color.black)
            }
        }
        .onAppear {
            store.requestSnapshot()
        }
    }
}

private struct WaterPill: View {
    let water: Double
    let action: () -> Void

    private var glassesText: String {
        let rounded = water.rounded()
        if abs(water - rounded) < 0.05 {
            return "\(Int(rounded))"
        }

        return String(format: "%.1f", water)
    }

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                HStack(spacing: 3) {
                    Image(systemName: "drop.fill")
                        .font(.system(size: 10, weight: .black))
                    Text(glassesText)
                        .font(.system(size: 15, weight: .black, design: .rounded))
                    Image(systemName: "plus.circle.fill")
                        .font(.system(size: 10, weight: .black))
                }
                .foregroundStyle(Color(red: 0.28, green: 0.93, blue: 1))
                .lineLimit(1)
                .minimumScaleFactor(0.62)

                Text("น้ำ")
                    .font(.system(size: 8, weight: .bold, design: .rounded))
                    .foregroundStyle(.white.opacity(0.52))
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(
                LinearGradient(
                    colors: [
                        Color(red: 0.02, green: 0.17, blue: 0.20).opacity(0.96),
                        Color(red: 0.02, green: 0.28, blue: 0.34).opacity(0.86)
                    ],
                    startPoint: .leading,
                    endPoint: .trailing
                ),
                in: RoundedRectangle(cornerRadius: 14, style: .continuous)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color(red: 0.28, green: 0.93, blue: 1).opacity(0.24), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("เพิ่มน้ำหนึ่งแก้ว")
    }
}

private struct WatchTopBar: View {
    let connectionText: String

    var body: some View {
        HStack(spacing: 8) {
            Image("VelaLogo")
                .resizable()
                .scaledToFill()
                .frame(width: 24, height: 24)
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                .shadow(color: Color(red: 1, green: 0.42, blue: 0).opacity(0.45), radius: 6)

            VStack(alignment: .leading, spacing: 1) {
                Text("Vela Core")
                    .font(.system(size: 13, weight: .black, design: .rounded))
                    .foregroundStyle(.orange)
                    .lineLimit(1)

                Text(connectionText)
                    .font(.system(size: 9, weight: .bold, design: .rounded))
                    .foregroundStyle(.white.opacity(0.58))
                    .lineLimit(1)
            }

            Spacer(minLength: 6)
        }
    }
}

private struct PhoneCoreHeart: View {
    let score: Int
    let mood: String
    let compact: Bool

    @State private var breathing = false

    private var progress: Double {
        min(1, max(0, Double(score) / 100))
    }

    private var beatDuration: Double {
        score >= 80 ? 0.62 : score == 0 ? 1.8 : 1.05
    }

    private var heartSize: CGFloat {
        compact ? 116 : 132
    }

    var body: some View {
        VStack(spacing: compact ? 2 : 4) {
            ZStack {
                Aura(progress: progress, breathing: breathing)

                PhoneHeartShape()
                    .fill(Color.white.opacity(0.06))
                    .overlay(
                        PhoneHeartShape()
                            .stroke(Color(red: 1, green: 0.42, blue: 0).opacity(0.28), lineWidth: 2)
                    )

                PhoneHeartShape()
                    .fill(
                        LinearGradient(
                            colors: [
                                Color(red: 1.0, green: 0.70, blue: 0.28),
                                Color(red: 1.0, green: 0.42, blue: 0.00),
                                Color(red: 1.0, green: 0.20, blue: 0.04)
                            ],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                    .mask(alignment: .bottom) {
                        GeometryReader { geometry in
                            VStack(spacing: 0) {
                                Spacer(minLength: 0)
                                Rectangle()
                                    .frame(height: max(1, geometry.size.height * progress))
                            }
                        }
                    }
                    .shadow(color: Color(red: 1, green: 0.42, blue: 0).opacity(progress > 0 ? 0.74 : 0.22), radius: breathing ? 18 : 10)

                PhoneHeartShape()
                    .stroke(Color(red: 1, green: 0.42, blue: 0).opacity(0.46), lineWidth: 1.2)

                PhoneFace(mood: mood)
                    .frame(width: heartSize, height: heartSize)
                    .offset(y: breathing ? -2 : 1)
            }
            .aspectRatio(1, contentMode: .fit)
            .frame(width: heartSize, height: heartSize)
            .scaleEffect(breathing ? 1.035 : 0.99)
            .animation(.easeInOut(duration: beatDuration).repeatForever(autoreverses: true), value: breathing)
            .animation(.spring(response: 0.72, dampingFraction: 0.78), value: score)
            .onAppear {
                breathing = true
            }

            Text(score == 0 ? "ยังไม่มีคะแนนวันนี้" : "เติมแล้ว \(score)%")
                .font(.system(size: 10, weight: .bold, design: .rounded))
                .foregroundStyle(score == 0 ? .white.opacity(0.46) : .orange)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct Aura: View {
    let progress: Double
    let breathing: Bool

    var body: some View {
        Circle()
            .fill(
                RadialGradient(
                    colors: [
                        Color(red: 1, green: 0.44, blue: 0).opacity(progress > 0 ? 0.36 : 0.18),
                        Color(red: 1, green: 0.22, blue: 0).opacity(0.12),
                        .clear
                    ],
                    center: .center,
                    startRadius: 8,
                    endRadius: breathing ? 92 : 70
                )
            )
            .scaleEffect(breathing ? 1.12 : 0.96)
            .blur(radius: 2)
    }
}

private struct PhoneFace: View {
    let mood: String

    var body: some View {
        Canvas { context, size in
            let sx = size.width / 100
            let sy = size.height / 100
            let lineWidth = max(2.0, min(sx, sy) * 3.5)

            func point(_ x: Double, _ y: Double) -> CGPoint {
                CGPoint(x: x * sx, y: y * sy)
            }

            func ellipse(cx: Double, cy: Double, r: Double) -> CGRect {
                CGRect(x: (cx - r) * sx, y: (cy - r) * sy, width: r * 2 * sx, height: r * 2 * sy)
            }

            let white = GraphicsContext.Shading.color(.white)

            switch mood {
            case "sad":
                context.fill(Path(ellipseIn: ellipse(cx: 34, cy: 38, r: 4.5)), with: white)
                context.fill(Path(ellipseIn: ellipse(cx: 66, cy: 38, r: 4.5)), with: white)
                var mouth = Path()
                mouth.move(to: point(45, 52))
                mouth.addQuadCurve(to: point(55, 52), control: point(50, 46))
                context.stroke(mouth, with: white, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            case "angry", "stressed":
                var leftBrow = Path()
                leftBrow.move(to: point(28, 32))
                leftBrow.addLine(to: point(38, 36))
                context.stroke(leftBrow, with: white, style: StrokeStyle(lineWidth: max(2, min(sx, sy) * 3), lineCap: .round))

                var rightBrow = Path()
                rightBrow.move(to: point(72, 32))
                rightBrow.addLine(to: point(62, 36))
                context.stroke(rightBrow, with: white, style: StrokeStyle(lineWidth: max(2, min(sx, sy) * 3), lineCap: .round))

                context.fill(Path(ellipseIn: ellipse(cx: 34, cy: 40, r: 4)), with: white)
                context.fill(Path(ellipseIn: ellipse(cx: 66, cy: 40, r: 4)), with: white)

                var mouth = Path()
                mouth.move(to: point(45, 49))
                mouth.addLine(to: point(55, 49))
                context.stroke(mouth, with: white, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            case "sleepy", "tired":
                var leftEye = Path()
                leftEye.move(to: point(30, 38))
                leftEye.addQuadCurve(to: point(38, 38), control: point(34, 35))
                context.stroke(leftEye, with: white, style: StrokeStyle(lineWidth: max(2, min(sx, sy) * 3), lineCap: .round))

                var rightEye = Path()
                rightEye.move(to: point(62, 38))
                rightEye.addQuadCurve(to: point(70, 38), control: point(66, 35))
                context.stroke(rightEye, with: white, style: StrokeStyle(lineWidth: max(2, min(sx, sy) * 3), lineCap: .round))
                context.fill(Path(ellipseIn: ellipse(cx: 50, cy: 48, r: 2.5)), with: white)
            default:
                context.fill(Path(ellipseIn: ellipse(cx: 34, cy: 38, r: 4.5)), with: white)
                context.fill(Path(ellipseIn: ellipse(cx: 66, cy: 38, r: 4.5)), with: white)
                var mouth = Path()
                mouth.move(to: point(45, 47))
                mouth.addQuadCurve(to: point(55, 47), control: point(50, 54))
                context.stroke(mouth, with: white, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            }
        }
    }
}

private struct ScorePill: View {
    let title: String
    let value: String
    let tint: Color

    var body: some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.system(size: 16, weight: .black, design: .rounded))
                .foregroundStyle(tint)
                .lineLimit(1)
                .minimumScaleFactor(0.68)

            Text(title)
                .font(.system(size: 8, weight: .bold, design: .rounded))
                .foregroundStyle(.white.opacity(0.52))
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 6)
        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

private struct InfoRow: View {
    let title: String
    let value: String

    var body: some View {
        HStack {
            Text(title)
                .foregroundStyle(.white.opacity(0.58))
            Spacer()
            Text(value)
                .foregroundStyle(.white)
                .font(.system(size: 10, weight: .heavy, design: .rounded))
        }
        .font(.system(size: 10, weight: .bold, design: .rounded))
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}

private struct PhoneHeartShape: Shape {
    func path(in rect: CGRect) -> Path {
        let sx = rect.width / 100
        let sy = rect.height / 100

        func p(_ x: Double, _ y: Double) -> CGPoint {
            CGPoint(x: rect.minX + x * sx, y: rect.minY + y * sy)
        }

        var path = Path()
        path.move(to: p(50, 85))
        path.addLine(to: p(46, 81))
        path.addCurve(to: p(10, 28), control1: p(18, 53), control2: p(10, 40))
        path.addCurve(to: p(30, 8), control1: p(10, 16), control2: p(18, 8))
        path.addCurve(to: p(50, 20), control1: p(38, 8), control2: p(45, 13))
        path.addCurve(to: p(70, 8), control1: p(55, 13), control2: p(62, 8))
        path.addCurve(to: p(90, 28), control1: p(82, 8), control2: p(90, 16))
        path.addCurve(to: p(54, 81), control1: p(90, 40), control2: p(82, 53))
        path.addLine(to: p(50, 85))
        path.closeSubpath()
        return path
    }
}
