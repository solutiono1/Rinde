/* The 3D icons are real rendered PNGs from realvjy/3dicons (CC0 1.0), clay
   style, recoloured to the Rinde green ramp. Provenance is in
   internal/ASSETS.md. They are decorative, so they carry an empty alt. */

export type Icon3DName =
	| "at"
	| "wallet"
	| "chart"
	| "card"
	| "lock"
	| "link"
	| "3d-coin"
	| "rocket"
	| "star"

export default function Icon3D({
	name,
	size = 64,
	className,
}: {
	name: Icon3DName
	size?: number
	className?: string
}) {
	return (
		<img
			src={`/img/3d/${name}.png`}
			alt=""
			aria-hidden="true"
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			className={className}
			style={{ width: size, height: size, display: "block" }}
		/>
	)
}
