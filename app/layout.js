import "./globals.css";

export const metadata = {
  title: "Conversation Tree",
  description: "Branch and explore conversations with AI",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-950 text-slate-100">
        {children}
      </body>
    </html>
  );
}
