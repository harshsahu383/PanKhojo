# PANKhojo local records preview

Use fictional details only. The preview uses the MySQL database `pankhojo_local_preview`. It copies table definitions from the loopback `pankhojo_db` schema and applies the session and customer records migrations to the preview database. No existing customer or admin records are copied.

## Open the preview

- [Customer website](http://localhost:5180/) and [Happy customers](http://localhost:5180/#happy-customers)
- [Admin sign-in](http://localhost:5180/admin) → **Excel & feedback**
- Open `backend/.env.local-preview/access.txt` locally for the demo sign-in and the shared Excel password. Keep this folder private and out of source control.

To restart after closing the servers, use two PowerShell terminals in this project. Run `npm.cmd run preview:local` in `backend` and in `frontend`. The API listens on localhost port 4010. Both projects need their npm dependencies and the backend needs its local MySQL configuration. The test inbox clears on backend restart. Demo requests and workbooks persist.

## Try it

1. On the website start a request using a fresh address such as `sample01@example.test`, mobile `9000000000` and Aadhaar `000000000000`. Opt in to a reminder and continue to review. Leave this request unpaid.
2. Start a second request using a different email. Choose **Simulate successful payment**. In admin open **Requests overview**, update its status to **Completed**, enter the fictional PAN `AAAAA0000A` and complete delivery.
3. Open **Excel & feedback** and download both workbooks. The leads file includes payment-reference contacts and contacts who opted in at review. Duplicate email and mobile pairs appear once. The completed file includes the request reference, name, mobile, email, PAN and Aadhaar. Each download is a snapshot. Download again for newer entries.
4. In **Local test inbox**, use **Run reminder test** to make all waiting demo reminders due immediately. Only opted-in unpaid contacts should receive a simulated reminder. The normal delay is 24 hours from first opt-in, once per email. Clicking the reminder link opens a new form. No Aadhaar is embedded in the link.
5. Expand the completion email for your second request and open the feedback form. Each invitation is valid for 30 days and accepts one submission. Leaving publication consent unchecked keeps feedback private. With consent, admin can publish or unpublish it. Reload the homepage to see the change.

## Archive and recovery

The backend maintains two password-encrypted files in `backend/.env.local-preview/workbooks`. Open downloaded copies. Keep the originals closed and unchanged. A missing or mismatched completed workbook blocks new archival and delivery. Restore the correct encrypted file and password before retrying the same PAN. Once the workbook passes verification, the app removes the completed request's Aadhaar and last four digits from the request and linked payment payload. This does not rewrite unrelated orders, earlier backups, transaction logs or copies already downloaded.

The three approved testimonials are included in the homepage. Additional testimonials require customer consent and admin approval. Real use needs a review of authorization to retain full identity numbers, consent, retention and deletion, restricted durable storage and tested recovery of both encrypted files and keys. Feedback, reminders and on-demand encrypted exports run independently of archival. The dedicated archive is disabled by default outside the local preview. Enabling the archive processes existing completed requests on startup.
