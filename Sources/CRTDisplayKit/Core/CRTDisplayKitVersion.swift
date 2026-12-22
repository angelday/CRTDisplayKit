/// The CRTDisplayKit release this library belongs to.
///
/// One version covers the whole package. The Swift library, the command-line
/// tool, the JavaScript engine, and the C++ code share palette data and test
/// vectors, so they share one number. `JavaScript/package.json` and
/// `Cpp/Include/crtdisplaykit/Version.hpp` declare the same version, and
/// `PackageVersionTests` keeps the three equal.
public enum CRTDisplayKitVersion {
    public static let current = "0.4.0"
}
