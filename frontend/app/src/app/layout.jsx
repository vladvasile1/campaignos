import Link from "next/link";
import "./globals.css";

export const metadata = {
  title: "CampaignOS",
  description: "Campanii, creatori și colaborări într-un singur loc.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ro">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}

        <footer className="border-t border-slate-800">
          <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 py-6 text-sm text-slate-500">
            <span>CampaignOS</span>

            <div className="flex gap-5">
              <Link href="/privacy" className="hover:text-slate-300">
                Confidențialitate
              </Link>

              <Link href="/terms" className="hover:text-slate-300">
                Termeni
              </Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}