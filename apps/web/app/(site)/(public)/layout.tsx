export default function SiteLayout({ children }: { children: React.ReactNode }) {
	return <div className="min-h-screen font-sans has-data-buyer-invoice:min-h-0">{children}</div>
}
