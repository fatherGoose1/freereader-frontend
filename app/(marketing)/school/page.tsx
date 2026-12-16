import type { Metadata } from "next";
import Link from "next/link";
import SchoolContactForm from "./SchoolContactForm";
import styles from "./school.module.css";

export const metadata: Metadata = {
  title: "FreeReader for Schools",
  description: "FreeReader EDU helps students with dyslexia, ADHD, and other reading challenges listen and follow along with school reading assignments. $10 per student per year.",
  alternates: { canonical: "/school" },
};

const benefits = [
  { title: "$10 per student per year", detail: "Pricing to support students while fitting in most budgets." },
  { title: "Easy setup", detail: "Share a redemption link with each student. Teachers are included at no extra cost." },
  { title: "Support along the way", detail: "We'll help you get set up and support you along the way." },
];

export default function SchoolPage() {
  return (
    <main className={styles.page}>
      <section className={styles.hero} aria-labelledby="school-heading">
        <div className={`wrap ${styles.inner}`}>
          <div className={styles.copy}>
            <h1 id="school-heading">Reading accessibility for students with dyslexia, ADHD, and other challenges.</h1>
            <p className={styles.lede}>FreeReader EDU helps students listen and follow along with school reading assignments. Turn PDFs, textbooks, and web pages into audio with read-along highlighting.</p>
          </div>
          <section className={styles.demo} aria-labelledby="school-demo-heading">
            <h2 id="school-demo-heading">See FreeReader in action.</h2>
            <p>A walkthrough of FreeReader for schools.</p>
            <div className={styles.demoVideo}>
              <div className={styles.demoPlaceholder}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="m10 9 5 3-5 3Z" fill="currentColor" stroke="none" />
                </svg>
                <span>School demo coming soon</span>
              </div>
            </div>
          </section>
          <ul className={styles.benefits} aria-label="School benefits">
            {benefits.map(({ title, detail }) => (
              <li key={title}>
                <span className={styles.check} aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.2 3.2 7.8-8" /></svg>
                </span>
                <span><strong>{title}</strong><span>{detail}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className={styles.contactSection}>
        <div className="wrap">
          <section className={styles.purchase} aria-labelledby="school-purchase-heading">
            <div>
              <h2 id="school-purchase-heading">$10 per student per year</h2>
              <p>Sign in or create an account to set up your admin portal, choose how many licenses you need, and pay online.</p>
            </div>
            <Link href="/reader/admin?signup=1">Buy student licenses <span aria-hidden="true">→</span></Link>
          </section>
          <aside className={styles.contact} aria-labelledby="school-contact-heading">
            <h2 id="school-contact-heading">Need help getting started?</h2>
            <p>Tell us a little about your school or district and we&apos;ll help you get started.</p>
            <SchoolContactForm />
            <p className={styles.direct}>Prefer to communicate via email? <a href="mailto:parker@freereaderforschools.com?subject=FreeReader%20for%20Schools">Email our team</a></p>
          </aside>
        </div>
      </div>
    </main>
  );
}
