import SwiftUI
import C64DisplayKit

/// VICE's VIC-II, CRT, and display settings with VICE's display format, presets, and the raw values.
struct SettingsPanel: View {
    @Bindable var model: ViewerModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("CRT settings (VICII)").font(.headline)
                VStack(alignment: .leading, spacing: 4) {
                    Picker("VIC-II model", selection: $model.vicIIModel) {
                        ForEach(C64VICEModel.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    Text(model.vicIIModel == .default ? "x64sc's default model." : "x64sc's default is the 8565.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                ForEach(C64VICESettings.Setting.allCases) { setting in
                    SettingSlider(setting: setting, value: $model.settings[setting])
                    if setting == .oddLinePhase {
                        Text("No effect for this color model.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .padding(.top, -10)
                    }
                }
                Toggle("U-only Delayline", isOn: $model.settings.uOnlyDelayLine)
                HStack {
                    Button("Proof of concept") { model.settings = .proofOfConcept(model: model.vicIIModel) }
                        .disabled(model.settings == .proofOfConcept(model: model.vicIIModel))
                    Button("VICE defaults") { model.settings = .viceDefaults(model: model.vicIIModel) }
                        .disabled(model.settings == .viceDefaults(model: model.vicIIModel))
                }
                Divider()
                VICEViewSettings(aspectMode: $model.aspectMode)
                Divider()
                VStack(alignment: .leading, spacing: 4) {
                    Text("Raw values").font(.caption).foregroundStyle(.secondary)
                    Text(rawValues)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(16)
        }
        .frame(width: 300)
    }

    private var rawValues: String {
        let settings = model.settings
        var lines = ["model".padding(toLength: 15, withPad: " ", startingAt: 0) + model.vicIIModel.rawValue]
        lines += C64VICESettings.Setting.allCases.map { setting in
            setting.rawValue.padding(toLength: 15, withPad: " ", startingAt: 0) + String(settings[setting])
        }
        lines.append("uOnlyDelayLine".padding(toLength: 15, withPad: " ", startingAt: 0)
            + (settings.uOnlyDelayLine ? "1" : "0"))
        lines += [
            ("aspectMode", model.aspectMode.rawValue.lowercased()),
        ].map { $0.0.padding(toLength: 15, withPad: " ", startingAt: 0) + $0.1 }
        return lines.joined(separator: "\n")
    }
}

/// VICE's display settings for VICE view mode. Only VICE's default filter, bicubic, and the off and true aspect
/// modes are supported.
private struct VICEViewSettings: View {
    @Binding var aspectMode: C64VICEAspectMode

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("VICE view").font(.headline)
            Picker("Aspect", selection: $aspectMode) {
                ForEach(C64VICEAspectMode.allCases) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            Text("Applies in VICE view mode, with VICE's bicubic filter. VICE's default aspect is true.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

private struct SettingSlider: View {
    let setting: C64VICESettings.Setting
    @Binding var value: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(setting.title)
                Spacer()
                Text(setting.displayString(for: value)).monospacedDigit()
            }
            // No step: a stepped macOS slider draws a tick mark for every value.
            Slider(value: Binding(get: { Double(value) }, set: { newValue in
                       let rounded = Int(newValue.rounded())
                       if rounded != value { value = rounded }
                   }),
                   in: Double(setting.range.lowerBound)...Double(setting.range.upperBound))
                .labelsHidden()
                .help("\(setting.range.lowerBound)...\(setting.range.upperBound)")
        }
    }
}
