import styles from "./marketing-knowledge.module.css"

const video = "/videos/invoicesph-onboarding-tutorial.mp4?v=20261209b"
const poster = "/videos/invoicesph-onboarding-tutorial-poster.jpg?v=20261209b"

export function MarketingVideo() {
	return (
		<section
			id="tutorial"
			className={`${styles.section} scroll-mt-20`}
			aria-labelledby="tutorial-title"
		>
			<div className={styles.container}>
				<div className="mx-auto max-w-3xl">
					<p className={`${styles.eyebrow} tracking-[0.12em]`}>VIDEO TUTORIAL · ABOUT 2½ MINUTES</p>
					<h2 id="tutorial-title" className={`${styles.heading} mt-2 text-2xl sm:text-3xl`}>
						How to onboard with invoices.ph
					</h2>
					<p className="mt-2 leading-7">
						Watch the steps from the first click to your support ticket. The video has on-screen
						captions and a voiceover, so turn your sound on to hear it.
					</p>
					<video
						className={styles.video}
						controls
						preload="metadata"
						playsInline
						poster={poster}
						width={1280}
						height={720}
						aria-label="Video tutorial: how to onboard with invoices.ph"
					>
						<source src={video} type="video/mp4" />
						Your browser cannot play this video.{" "}
						<a href={video} className="underline">
							Download the video
						</a>
						.
					</video>
					<p className={`${styles.muted} mt-3 text-xs leading-5`}>
						Demo walkthrough with fake data. invoices.ph is not the Bureau of Internal Revenue.
					</p>
				</div>
			</div>
		</section>
	)
}
