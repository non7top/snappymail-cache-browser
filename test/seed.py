import imaplib
import ssl
import sys
import time

subject = sys.argv[1] if len(sys.argv) > 1 else None
for attempt in range(30):
    try:
        imap = imaplib.IMAP4_SSL("dovecot", 993, ssl_context=ssl._create_unverified_context())
        break
    except OSError:
        time.sleep(1)
imap.login("test@example.test", "pass")
for name in [subject] if subject else [f"Seed message {i}" for i in range(1, 6)]:
    msg = f"From: Sender <sender@example.test>\r\nTo: test@example.test\r\nSubject: {name}\r\n\r\nText of {name}\r\n"
    status, detail = imap.append("INBOX", None, None, msg.encode())
    assert status == "OK", detail
imap.logout()
