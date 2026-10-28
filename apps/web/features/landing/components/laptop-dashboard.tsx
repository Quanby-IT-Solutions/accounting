"use client"

import { useRef, useState } from "react"
import Image from "next/image"

import styles from "./laptop-dashboard.module.css"
import { TiltedCard } from "./react-bits/tilted-card"

function DashboardPage({ enlarged = false }: { enlarged?: boolean }) {
	return (
		<>
			<Image
				src="/landing/dashboard-page.png"
				alt="Quanby Computerized Accounting System dashboard with the actual system navigation, sales totals, setup coverage, sales analytics and accounting calendar. Demonstration company data."
				width={1920}
				height={1108}
				sizes={enlarged ? "1920px" : "(max-width: 760px) 88vw, 880px"}
				className={styles.lightScreen}
			/>
			<Image
				src="/landing/dashboard-page-dark.png"
				alt="Quanby Computerized Accounting System dashboard in dark mode, showing the actual system interface with demonstration company data."
				width={1920}
				height={1108}
				sizes={enlarged ? "1920px" : "(max-width: 760px) 88vw, 880px"}
				className={styles.darkScreen}
			/>
		</>
	)
}

export function LaptopDashboard({ className = "" }: { className?: string }) {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const [actualSize, setActualSize] = useState(false)
	return (
		<figure className={`${styles.showcase} ${className}`} data-landing-reveal="">
			<div className={styles.glow} aria-hidden="true" />
			<TiltedCard
				className={styles.tilt}
				rotateAmplitude={2.5}
				scaleOnHover={1.004}
				label="The Quanby Computerized Accounting System system dashboard on a laptop. Move your pointer or use arrow keys to gently tilt. Press Escape to reset."
			>
				<div className={styles.laptop}>
					<div className={styles.groundShadow} aria-hidden="true" />
					<div className={styles.displayFrame}>
						<span className={styles.camera} aria-hidden="true" />
						<div className={styles.screen}>
							<DashboardPage />
						</div>
					</div>
					<div className={styles.base} aria-hidden="true" />
				</div>
			</TiltedCard>
			<figcaption>
				The Quanby Computerized Accounting System dashboard.{" "}
				<span>Demonstration company data.</span>
				<button
					type="button"
					onClick={() => {
						setActualSize(false)
						dialogRef.current?.showModal()
					}}
				>
					View dashboard <span aria-hidden="true">↗</span>
				</button>
			</figcaption>
			<dialog
				ref={dialogRef}
				className={styles.pageDialog}
				aria-labelledby="dashboard-preview-title"
				onClick={event => {
					if (event.target === event.currentTarget) dialogRef.current?.close()
				}}
			>
				<div className={styles.dialogHeader}>
					<div>
						<h2 id="dashboard-preview-title">Quanby Computerized Accounting System dashboard</h2>
						<p>Actual system interface · Demonstration company data</p>
					</div>
					<div className={styles.dialogActions}>
						<button
							className={styles.zoomButton}
							type="button"
							aria-pressed={actualSize}
							onClick={() => setActualSize(value => !value)}
						>
							{actualSize ? "Fit width" : "Actual size"}
						</button>
						<button
							type="button"
							aria-label="Close dashboard preview"
							onClick={() => dialogRef.current?.close()}
						>
							×
						</button>
					</div>
				</div>
				<div
					className={styles.dialogImage}
					data-actual-size={actualSize}
					tabIndex={0}
					aria-label="Dashboard page image"
				>
					<DashboardPage enlarged />
				</div>
			</dialog>
		</figure>
	)
}
