// Prints the ordinary windows on screen, front to back, each time they change:
// one JSON line of [id, pid, x, y, width, height]. Reads no titles or contents, so
// the Mac asks for no permission. Stops when Nextup closes its end of the pipe.
import CoreGraphics
import Foundation

setvbuf(stdout, nil, _IOLBF, 0)
DispatchQueue.global().async {
  while FileHandle.standardInput.availableData.count > 0 {}
  exit(0)
}

var last = ""
while true {
  autoreleasepool {
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    var rows: [String] = []
    for w in all {
      guard let layer = w[kCGWindowLayer as String] as? Int,
            let id = w[kCGWindowNumber as String] as? Int,
            let pid = w[kCGWindowOwnerPID as String] as? Int,
            let b = w[kCGWindowBounds as String] as? NSDictionary,
            let r = CGRect(dictionaryRepresentation: b) else { continue }
      // Nextup puts a layer one level down when only the desktop is behind.
      let own = pid == Int(getppid())
      guard layer == 0 || (own && layer == -1) else { continue }
      // Skip invisible helper windows. Alpha 0 is kept for Nextup's own layers, which start that way.
      if r.width < 50 || r.height < 50 { continue }
      if !own, (w[kCGWindowAlpha as String] as? Double ?? 1) < 0.05 { continue }
      rows.append("[\(id),\(pid),\(Int(r.minX)),\(Int(r.minY)),\(Int(r.width)),\(Int(r.height))]")
    }
    let line = "{\"windows\":[" + rows.joined(separator: ",") + "],\"desktop\":null}"
    if line != last { print(line); last = line }
  }
  usleep(100_000)
}
