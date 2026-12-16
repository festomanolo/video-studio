import Vision
import CoreImage
import Foundation

// Usage: avatar-frames <in dir> <out dir>
// For every PNG: cut the person out (Vision subject mask) and measure the mouth (face landmarks).
// Writes <out>/<name>.png (RGBA) and <out>/mouth.json: [{file, open, cx, cy, w}] (open = inner-lip height / width).
let a = CommandLine.arguments
let inDir = URL(fileURLWithPath: a[1]), outDir = URL(fileURLWithPath: a[2])
let mouthOnly = a.contains("--mouth-only") // green-screen clips are keyed by avatar-green.py instead
let files = try FileManager.default.contentsOfDirectory(atPath: inDir.path).filter { $0.hasSuffix(".png") }.sorted()
let ctx = CIContext()
var rows: [[String: Any]] = []
for f in files {
    let img = CIImage(contentsOf: inDir.appendingPathComponent(f))!
    let h = VNImageRequestHandler(ciImage: img)
    let seg = VNGenerateForegroundInstanceMaskRequest()
    let face = VNDetectFaceLandmarksRequest()
    try h.perform(mouthOnly ? [face] : [seg, face])
    if !mouthOnly, let obs = seg.results?.first {
        let buf = try obs.generateMaskedImage(ofInstances: obs.allInstances, from: h, croppedToInstancesExtent: false)
        try ctx.writePNGRepresentation(of: CIImage(cvPixelBuffer: buf), to: outDir.appendingPathComponent(f), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
    }
    var row: [String: Any] = ["file": f, "open": 0.0]
    if let fo = face.results?.first, let lips = fo.landmarks?.innerLips {
        let W = img.extent.width, H = img.extent.height
        let pts = lips.pointsInImage(imageSize: CGSize(width: W, height: H))
        let xs = pts.map { $0.x }, ys = pts.map { $0.y }
        let w = (xs.max()! - xs.min()!), hh = (ys.max()! - ys.min()!)
        row["open"] = Double(hh / max(w, 1)); row["w"] = Double(w)
        row["cx"] = Double((xs.max()! + xs.min()!) / 2); row["cy"] = Double(H - (ys.max()! + ys.min()!) / 2)
    }
    rows.append(row)
    print(f, row["open"]!)
}
let data = try JSONSerialization.data(withJSONObject: rows, options: [.prettyPrinted])
try data.write(to: outDir.appendingPathComponent("mouth.json"))
