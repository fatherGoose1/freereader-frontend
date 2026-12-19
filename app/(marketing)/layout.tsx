import Link from "next/link";
import BrandMark from "../components/BrandMark";
import { ThemeToggle } from "../components/Appearance";
import ChristmasStrip from "../components/ChristmasStrip";

export default function MarketingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <ChristmasStrip />
      <header className="site-header">
        <nav className="wrap" aria-label="Main navigation">
          <Link className="brand" href="/">
            <BrandMark />
            <span>FreeReader</span>
          </Link>
          <div className="links">
            <Link href="/#sources">Explore sources</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/support">Support</Link>
          </div>
          <div className="header-actions">
            <ThemeToggle className="home-appearance" />
            <Link className="author-cta school-cta" href="/school"><span>FreeReader </span>for Schools</Link>
          </div>
        </nav>
      </header>
      {children}
      <footer>
        <div className="wrap footer-main">
          <div className="footer-brand">
            <Link className="brand" href="/"><BrandMark /><span>FreeReader</span></Link>
            <p>The reading hub of the internet. Bring anything you want to read and hear it out loud.</p>
          </div>
          <div className="footer-links">
            <div><strong>Product</strong><Link href="/reader/audiobooks">Audiobook reader</Link><Link href="/pricing">Pricing</Link><Link href="/school">For schools</Link><Link href="/authors/submissions">Author publishing</Link><Link href="/#languages-heading">Languages</Link></div>
            <div><strong>Company</strong><Link href="/blog">Blog</Link><Link href="/support">Support</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/copyright">Copyright &amp; rights</Link></div>
          </div>
        </div>
        <div className="wrap footer-bottom"><span>© 2026 Prism Labs LLC</span><span>Made for listening and creating.</span></div>
      </footer>
    </>
  );
}
