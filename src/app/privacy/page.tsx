import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Privacy notice | Archimart',
  description:
    'How Archimart handles applications, enquiries, and account information.',
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <article className="mx-auto max-w-3xl space-y-8 text-sm leading-7 text-muted-foreground">
        <Link href="/" className="hover:underline">
          ← Archimart home
        </Link>
        <header>
          <h1 className="text-3xl font-semibold text-foreground">
            Privacy notice
          </h1>
          <p className="mt-3">Updated 30 November 2026</p>
          <p className="mt-4">
            Archimart is an admin-managed architecture marketplace. This notice
            explains how the site handles information sent through its
            professional application and client enquiry forms. It also explains
            the client account flow being prepared for a later release.
          </p>
        </header>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            Information you provide
          </h2>
          <p className="mt-2">
            A professional application includes your name, email, specialty,
            proposed public biography, and a private message to our team. You
            may also provide a phone number, business name, city, state, and
            portfolio URL. We record the application date, review status,
            internal review notes, and any profile linked to the application.
          </p>
          <p className="mt-3">
            An enquiry includes your name, email, message, and the plan or
            professional you asked about. You may also provide a phone number.
            We record when you accepted the enquiry consent statement, its
            version, the enquiry status, and internal follow-up notes.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            Client accounts when registration opens
          </h2>
          <p className="mt-2">
            Public client registration is currently disabled. When it opens, we
            will use your name and email address to create and manage your
            account. Better Auth stores a password hash, email verification
            status, and sign-in sessions; Archimart does not store your plain
            password. Your marketplace account records its client role and
            whether access is active, suspended, or closed. Administrators may
            access account status when managing access or privacy requests.
          </p>
          <p className="mt-3">
            We use Resend to deliver account verification and password recovery
            emails. Verification and recovery links contain temporary tokens. A
            verification email confirms control of an address; it does not grant
            administrator access. Account emails are for access and recovery,
            not marketing.
          </p>
          <p className="mt-3">
            Archimart has approved account and security-record retention rules
            for this later release. The related review and cleanup processes are
            not yet operating. You can request access, correction, or closure
            through the contact below. Closure may not immediately erase records
            needed for a dispute, complaint, or other lawful obligation.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            How we use and share it
          </h2>
          <p className="mt-2">
            Archimart administrators review applications, decide whether to
            create a professional profile, and follow up on enquiries manually.
            An application does not create an account or publish a profile.
            Administrators may edit an applicant&apos;s proposed biography
            before publishing a profile. Published profiles may show the
            approved name, biography, specialty, and location; the contact email
            and phone stored for administration are not displayed on the public
            profile.
          </p>
          <p className="mt-3">
            Enquiries are not public. For authenticated marketplace enquiries,
            the assigned approved professional can see the enquiry message in
            their private inbox. Archimart may manually share contact details
            where needed to handle an enquiry. The existing anonymous enquiry
            process remains administrator-managed. The application does not send
            automated enquiry notifications or marketing messages.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            Storage and access
          </h2>
          <p className="mt-2">
            The site runs on Vercel and stores submitted application, enquiry,
            and authentication records in Neon PostgreSQL. Account emails are
            delivered through Resend when configured. Within the Archimart
            application, only signed-in administrators with an active
            administrator record can view submissions and internal notes. Public
            pages show only profiles and plans that administrators have
            published.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            How long we keep records
          </h2>
          <p className="mt-2">
            A designated administrator reviews pending applications and open
            enquiries at least every 90 days. Approved applications without a
            linked profile are also reviewed every 90 days. We delete rejected
            applications 12 months after final review and approved applications
            12 months after a profile is created. A public profile is managed
            separately from its original application.
          </p>
          <p className="mt-3">
            We delete spam enquiries after 30 days. We delete closed enquiries
            12 months after closure or the last follow-up, whichever is later.
            Internal notes are removed with their related application or
            enquiry. An administrator may extend a period where needed for a
            legal dispute, unresolved complaint, or another lawful obligation;
            the reason and next review date are recorded.
          </p>
          <p className="mt-3">
            For accounts when registration opens, unverified and unused
            identities become eligible for deletion 30 days after creation,
            after checks for incomplete registration, outstanding requests, and
            justified holds. We keep active and suspended marketplace accounts
            while they remain open. We review closed accounts for deletion 12
            months after approved closure. Rejecting a professional application
            does not itself close an account.
          </p>
          <p className="mt-3">
            We keep professional review, profile-claim, and account-status
            events until 12 months after account closure or final resolution of
            a dispute, whichever is later. Verification and password-recovery
            links have their own validity periods; unused expired verification
            records are scheduled for removal within seven days after expiry,
            subject to justified holds. Registration recovery markers are valid
            for seven days and cannot authorize recovery after expiry. Expired
            rate-limit counters are scheduled for daily cleanup once their
            expiry is more than 24 hours past. These V2 cleanup processes have
            not yet been activated.
          </p>
          <p className="mt-3">
            V1 reviews and deletions are handled manually. Approved V2 deletion
            and cleanup procedures still need implementation. Deletion from the
            active database may not immediately remove information from
            historical backups, snapshots, or exports. Those copies have
            separate retention settings and handling. Restored data must be
            checked against the deletion record before it is used.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground">
            Privacy requests
          </h2>
          <p className="mt-2">
            You may ask Archimart to review, correct, or delete information you
            submitted. We may ask for information needed to confirm that the
            record belongs to you before acting on a request. Send privacy and
            data requests to{' '}
            <a
              href="mailto:archimartng@gmail.com"
              className="underline hover:text-foreground"
            >
              archimartng@gmail.com
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  )
}
