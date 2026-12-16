import Icon3D, { type Icon3DName } from "../ui/Icon3D"
import styles from "../../styles/app-page.module.css"

export default function PageHead({
	icon,
	title,
	sub,
}: {
	icon: Icon3DName
	title: string
	sub: string
}) {
	return (
		<header className={styles.head}>
			{/* The glyph is a mark on the page, not the subject of it. Haawi and
			   Comparta both keep it small and seated in a tile so it has an edge
			   to line up against; a loose 3D object beside a heading never looks
			   placed, it looks dropped. */}
			<span className={styles.headIcon}>
				<Icon3D name={icon} size={30} />
			</span>
			<div className={styles.headText}>
				<h1 className={styles.title}>{title}</h1>
				<p className={styles.sub}>{sub}</p>
			</div>
		</header>
	)
}
