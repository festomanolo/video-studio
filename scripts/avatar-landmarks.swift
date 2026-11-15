import Vision
import CoreImage
import Foundation

// Usage: swift scripts/avatar-landmarks.swift <dir of cut PNGs>
// Face landmarks per frame for scripts/avatar-pack.py (mouth patches, blinks, head pose).
// Writes <dir>/landmarks.json: [{file, roll, yaw, pitch, outer:[[x,y]], inner:[[x,y]], leye:[[x,y]], reye:[[x,y]], contour:[[x,y]]}]
// in image pixels, y measured from the top.
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let files = try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".png") }.sorted()
var rows: [[String: Any]] = []
for f in files {
    let img = CIImage(contentsOf: dir.appendingPathComponent(f))!
    let W = img.extent.width, H = img.extent.height
    let req = VNDetectFaceLandmarksRequest()
    try VNImageRequestHandler(ciImage: img).perform([req])
    var row: [String: Any] = ["file": f]
    if let fo = req.results?.first, let lm = fo.landmarks {
        let pts: (VNFaceLandmarkRegion2D?) -> [[Double]] = { r in
            (r?.pointsInImage(imageSize: CGSize(width: W, height: H)) ?? []).map { [Double($0.x), Double(H - $0.y)] }
        }
        row["outer"] = pts(lm.outerLips)
        row["inner"] = pts(lm.innerLips)
        row["leye"] = pts(lm.leftEye)
        row["reye"] = pts(lm.rightEye)
        row["contour"] = pts(lm.faceContour)
        row["roll"] = fo.roll?.doubleValue ?? 0
        row["yaw"] = fo.yaw?.doubleValue ?? 0
        row["pitch"] = fo.pitch?.doubleValue ?? 0
    }
    rows.append(row)
}
let data = try JSONSerialization.data(withJSONObject: rows)
try data.write(to: dir.appendingPathComponent("landmarks.json"))
print("frames", rows.count)
