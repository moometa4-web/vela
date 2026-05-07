import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Vela Health",
  description: "How Vela Health stores data, what stays on device, and what controls users have.",
};

export default function PrivacyPage() {
  return (
    <main className="info-page">
      <div className="info-shell">
        <Link href="/" className="info-back" aria-label="Back to Vela">
          ←
        </Link>

        <section className="info-hero">
          <div className="info-kicker">Vela Health</div>
          <h1>Privacy Policy</h1>
          <p>
            Vela keeps your health logs, goals, reminders, and notes on your device unless you choose to sign in, sync, or create a backup.
          </p>
        </section>

        <section className="info-card">
          <h2>What Vela stores</h2>
          <div className="info-list">
            <div className="info-item">
              <strong>Health entries</strong>
              <span>Daily steps, water, sleep, workout, food logs, calories, mood, and notes.</span>
            </div>
            <div className="info-item">
              <strong>Profile settings</strong>
              <span>Your display name, daily goals, TDEE profile, reminder times, and local app settings.</span>
            </div>
            <div className="info-item">
              <strong>Friends</strong>
              <span>Friend codes, names, levels, mood, and EXP that you choose to share or add.</span>
            </div>
            <div className="info-item">
              <strong>Apple Health imports</strong>
              <span>
                Vela can import allowed Apple Health summaries like steps, sleep, workouts, energy, and heart-rate data.
              </span>
            </div>
            <div className="info-item">
              <strong>Subscription status</strong>
              <span>
                If Vela Premium is enabled, the app may store subscription status and renewal dates. Vela does not store payment card details.
              </span>
            </div>
          </div>
        </section>

        <section className="info-card">
          <h2>What leaves your device</h2>
          <div className="info-list">
            <div className="info-item">
              <strong>Nothing by default</strong>
              <span>
                Vela does not automatically sync your health data until you sign in with email and choose to sync.
              </span>
            </div>
            <div className="info-item">
              <strong>Optional sync</strong>
              <span>
                If enabled, Vela can keep your profile, settings, daily entries, and friends available for your account.
              </span>
            </div>
            <div className="info-item">
              <strong>Backup exports only when you ask</strong>
              <span>
                If you tap Backup, Vela creates a file on your device so you can keep a copy.
              </span>
            </div>
            <div className="info-item">
              <strong>Friend info only when you share it</strong>
              <span>
                Friend info leaves your device only when you choose to share it or sync your account.
              </span>
            </div>
            <div className="info-item">
              <strong>Notifications are optional</strong>
              <span>
                Reminder alerts are used only if you enable them.
              </span>
            </div>
            <div className="info-item">
              <strong>Health data stays inside Apple Health permissions</strong>
              <span>
                Apple Health data is available to Vela only after you approve access.
              </span>
            </div>
            <div className="info-item">
              <strong>Payments are handled by Apple</strong>
              <span>
                Premium subscriptions are handled by Apple. Apple handles checkout, billing, cancellation, and payment methods.
              </span>
            </div>
          </div>
        </section>

        <section className="info-card">
          <h2>Your controls</h2>
          <div className="info-list">
            <div className="info-item">
              <strong>Edit anytime</strong>
              <span>You can update today or past-day records directly inside the app.</span>
            </div>
            <div className="info-item">
            <strong>Backup and restore</strong>
              <span>Use Backup &amp; Restore in Profile to move or recover your local data.</span>
            </div>
            <div className="info-item">
              <strong>Delete local data</strong>
              <span>
                Use Delete Local Data in Profile to erase the health data saved on this device.
              </span>
            </div>
            <div className="info-item">
              <strong>Manage subscriptions</strong>
              <span>
                You can restore purchases in Vela and manage or cancel App Store subscriptions from your Apple ID subscription settings.
              </span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
