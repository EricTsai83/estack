import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./styles.css";

export const metadata: Metadata = {
  title: "RepoScope · GitHub dashboard",
  description:
    "Choose your weekly GitHub focus and track issues, pull requests, Actions and production deployments.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
