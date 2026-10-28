"use client"

import type { CSSProperties } from "react"
import Image from "next/image"

import styles from "./qas-hero.module.css"
import { TiltedCard } from "./react-bits/tilted-card"

/** The supplied QAS artwork mounted on a dimensional, pointer-responsive ceramic plate. */
export function QasHero({ className = "" }: { className?: string }) {
	return (
		<div className={`${styles.stage} ${className}`}>
			<div className={styles.ambientLight} aria-hidden="true" />
			<div className={styles.groundShadow} aria-hidden="true" />
			<div className={styles.float}>
				<TiltedCard
					rotateAmplitude={18}
					scaleOnHover={1.04}
					magneticAmplitude={0.2}
					label="Quanby Computerized Accounting System 3D logo. Move your pointer or use the arrow keys to tilt. Press Escape to reset."
				>
					<div className={styles.sculpture}>
						<div className={styles.backPlate} aria-hidden="true" />
						{Array.from({ length: 24 }, (_, index) => (
							<div
								key={index}
								className={styles.edge}
								style={{ "--edge": index } as CSSProperties}
								aria-hidden="true"
							/>
						))}
						<div className={styles.face}>
							<div className={styles.innerBevel} aria-hidden="true" />
							<div className={styles.logoSurface}>
								<Image
									src="/QAS.jpeg"
									alt="Quanby Computerized Accounting System logo: navy Q with a red invoice and calculator, and a gold coin"
									width={2000}
									height={2000}
									sizes="(max-width: 640px) 195px, 280px"
									priority
									className={styles.logo}
									draggable={false}
								/>
							</div>
							<div className={styles.faceSheen} aria-hidden="true" />
						</div>
					</div>
				</TiltedCard>
			</div>
		</div>
	)
}
