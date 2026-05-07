import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Support | Vela Health",
  description: "Support and FAQ for Vela Health.",
};

export default function SupportPage() {
  return (
    <main className="info-page">
      <div className="info-shell">
        <Link href="/" className="info-back" aria-label="Back to Vela">
          ←
        </Link>

        <section className="info-hero">
          <div className="info-kicker">Help &amp; FAQ</div>
          <h1>Support</h1>
          <p>
            Quick help for using Vela, keeping your data safe, and moving to another device.
          </p>
        </section>

        <section className="info-card">
          <h2>Common questions</h2>
          <div className="info-list">
            <div className="info-item">
              <strong>How do I keep my data safe?</strong>
              <span>Use Export Backup in Profile before changing browsers, clearing storage, or moving to another device.</span>
            </div>
            <div className="info-item">
              <strong>Why didn’t a reminder appear?</strong>
              <span>Check that notifications are allowed and that the reminder is turned on in Settings.</span>
            </div>
            <div className="info-item">
              <strong>How does Food &amp; TDEE work?</strong>
              <span>Add meals on Home. Vela compares what you eat with your daily energy target.</span>
            </div>
            <div className="info-item">
              <strong>Can I fix a past day?</strong>
              <span>Yes. Pick an earlier day from the top date strip, then update your saved entry.</span>
            </div>
            <div className="info-item">
              <strong>How do I add a real friend?</strong>
              <span>Share your Vela code or send your friend file, then add it from Profile.</span>
            </div>
            <div className="info-item">
              <strong>How does Apple Watch sync work?</strong>
              <span>
                Connect Apple Health once. If you wear Apple Watch, the allowed data can help Vela update your day.
              </span>
            </div>
          </div>
        </section>

        <section className="info-card">
          <h2>Data help</h2>
          <div className="info-list">
            <div className="info-item">
              <strong>Backup</strong>
              <span>Save a copy of your Vela data before moving devices.</span>
            </div>
            <div className="info-item">
              <strong>Restore</strong>
              <span>Bring back a saved copy when you need it.</span>
            </div>
            <div className="info-item">
              <strong>Friends</strong>
              <span>Use a Vela code or friend file to connect with another Vela user.</span>
            </div>
            <div className="info-item">
              <strong>Delete Local Data</strong>
              <span>Erase the saved health data stored on this device and start fresh.</span>
            </div>
            <div className="info-item">
              <strong>Apple Health Sync</strong>
              <span>Imports supported Apple Health summaries into Vela without changing your water, meals, mood, or notes.</span>
            </div>
          </div>
        </section>

        <section className="info-card">
          <h2>Need more help?</h2>
          <p>Open Profile and check Backup, Apple Health, and Friends first. Those settings cover the most common issues.</p>
        </section>
      </div>
    </main>
  );
}
