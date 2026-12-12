import "./globals.css";

export const metadata = {
  title: "CampaignOS — Agency & Talent OS",
  description: "Brief Parser cu 2 Rezumate, Selecție Creatori în 2 Etape & Audit Multimodal AI",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ro">
      <body className="min-h-screen bg-slate-950 text-slate-100">{children}</body>
    </html>
  );
}
