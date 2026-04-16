"use client"

import { useEffect, useState } from "react"
import Lottie from "lottie-react"

import psms1Animation from "@/public/animations/yellow_document.json"
import psms2Animation from "@/public/animations/yellow_document.json"
import psms3Animation from "@/public/animations/yellow_document.json"

const animations = [psms1Animation, psms2Animation, psms3Animation]
export function LottieCarousel() {
	const [currentIndex, setCurrentIndex] = useState(0)

	useEffect(() => {
		const interval = setInterval(() => {
			setCurrentIndex(prevIndex => (prevIndex + 1) % animations.length)
		}, 5000) // Change animation every 5 seconds

		return () => clearInterval(interval)
	}, [])

	return (
		<div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-muted p-8">
			{animations.map((animation, index) => (
				<div
					key={index}
					className="absolute inset-0 flex items-center justify-center transition-opacity duration-1000 ease-in-out"
					style={{
						opacity: currentIndex === index ? 1 : 0,
						pointerEvents: currentIndex === index ? "auto" : "none",
					}}
				>
					<Lottie animationData={animation} loop={true} className="h-[300px] w-[300px]" />
				</div>
			))}

			{/* Carousel indicators */}
			<div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 z-10">
				{animations.map((_, index) => (
					<button
						key={index}
						onClick={() => setCurrentIndex(index)}
						className={`h-2 rounded-full transition-all ${
							currentIndex === index ? "w-8 bg-primary" : "w-2 bg-primary/30"
						}`}
						aria-label={`Go to animation ${index + 1}`}
					/>
				))}
			</div>
		</div>
	)
}
