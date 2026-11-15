import Vision
import CoreImage
import Foundation

// Usage: swift scripts/avatar-landmarks.swift <dir of cut PNGs>
// Face landmarks per frame for scripts/avatar-pack.py (mouth patches, blinks, head pose).
// Writes <dir>/landmarks.json: [{file, roll, yaw, pitch, outer:[[x,y]], inner:[[x,y]], leye:[[x,y]], reye:[[x,y]]}]
// in image pixels, y measured from the top.
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
