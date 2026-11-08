package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
)

// Original geometric application icon, generated in code; no borrowed branding.
var trayIcon = func() []byte {
	im := image.NewNRGBA(image.Rect(0, 0, 32, 32))
	for y := 0; y < 32; y++ {
		for x := 0; x < 32; x++ {
			dx, dy := x-16, y-16
			if dx*dx+dy*dy < 225 {
				im.Set(x, y, color.NRGBA{R: 231, G: 83, B: 76, A: 255})
			}
			if x >= 13 && x <= 22 && y >= 10+(x-13)/2 && y <= 22-(x-13)/2 {
				im.Set(x, y, color.NRGBA{R: 255, G: 255, B: 255, A: 255})
			}
		}
	}
	var b bytes.Buffer
	_ = png.Encode(&b, im)
	return b.Bytes()
}()
