"use client"

import { useEffect, useState } from "react"
import Lottie from "lottie-react"

import psms1Animation from "@/public/animations/yellow_document.json"

const animations = [psms1Animation, psms1Animation, psms1Animation]
export function LottieCarousel() {
	const [currentIndex, setCurrentIndex] = useState(0)

	useEffect(() => {
		const interval = setInterval(() => {
			setCurrentIndex(prevIndex => (prevIndex + 1) % animations.length)
		}, 5000) // Change animation every 5 seconds

		return () => clearInterval(interval)
	}, [])

	return (
		<div className="bg-muted relative flex h-full w-full items-center justify-center overflow-hidden p-8">
			{animations.map((animation, index) => (
				<div
					key={index}
					className="absolute inset-0 flex items-center justify-center transition-opacity duration-1000 ease-in-out"
					style={{
						opacity: currentIndex === index ? 1 : 0,
						pointerEvents: currentIndex === index ? "auto" : "none",
					}}
				>
					<Lottie animationData={animation} loop={true} className="size-75" />
				</div>
			))}

			{/* Carousel indicators */}
			<div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2">
				{animations.map((_, index) => (
					<button
						key={index}
						onClick={() => setCurrentIndex(index)}
						className={`h-2 rounded-full transition-all ${
							currentIndex === index ? "bg-primary w-8" : "bg-primary/30 w-2"
						}`}
						aria-label={`Go to animation ${index + 1}`}
					/>
				))}
			</div>
		</div>
	)
}
