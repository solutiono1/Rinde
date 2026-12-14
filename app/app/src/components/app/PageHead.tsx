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
			<Icon3D name={icon} size={56} />
			<div className={styles.headText}>
				<h1 className={styles.title}>{title}</h1>
				<p className={styles.sub}>{sub}</p>
			</div>
		</header>
	)
}
