import { type CSSProperties } from "react"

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
			/* The prop is the fallback of a custom property, not a width. An
			   inline width beats any stylesheet, which silently killed every
			   responsive rule ever written against these icons: a media query
			   setting .panelIcon { width: 80px } did nothing at all. Declaring
			   --icon-size inline does not fix it either, since an inline custom
			   property wins the same way. Consuming one the stylesheet may
			   declare does: with no rule the prop still applies. */
			style={
				{
					width: `var(--icon-size, ${size}px)`,
					height: `var(--icon-size, ${size}px)`,
					display: "block",
				} as CSSProperties
			}
		/>
	)
}
