
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen font-sans">
      {/* No Next.js template nav/logo. Only landing content below. */}
      <main>{children}</main>
    </div>
  );
}
