/// A server decimal without its trailing zeros, for display only (UX-019):
/// "12.0000" reads "12", "12.5000" reads "12.5", "0.0625" stays.
String formatTrimmed(String value) => RegExp(r'^-?\d+\.\d+$').hasMatch(value)
    ? value.replaceFirst(RegExp(r'\.?0+$'), '')
    : value;
