# Dividend calendar

A small page you can open on your own computer. It estimates cash distributions for a list of stocks and funds from December 2026 through November 2027.

You type how many shares you own. The page multiplies that by the latest per-share amount and shows the result month by month. Canadian dollars and U.S. dollars are kept apart. The page does not convert between them, and it does not give investment or tax advice.

Numbers on the page are estimates from public dividend history. Companies and funds can change them.

## How to open it

The page reads `data/dividends.json`. Most browsers will not let it do that if you double-click `index.html`. Use a tiny local web server instead.

1. Open a terminal in this folder (the folder that contains `index.html`).
2. Run one of these:

```bash
python3 -m http.server 8000
```

On Windows, if that command is not found:

```bash
py -m http.server 8000
```

3. Open [http://localhost:8000](http://localhost:8000) in your browser.
4. Leave the terminal window open while you use the page. Press Ctrl+C in the terminal when you are done.

If the list of tickers does not appear, the page shows these same steps.

## What you can do on the page

- Type a share count next to each ticker. The boxes start at zero.
- Read the three boxes at the top: estimated Canadian-dollar cash, estimated U.S.-dollar cash, and the next payment still ahead.
- Scan the twelve months. Each line is per-share amount times your shares.
- Grey rows do not pay a cash distribution. The note says why.
- Amber labels mean the amount is an issuer estimate, or it could not be confirmed.
- Hide a ticker you do not want to see, or add one that is not in the file. Added tickers stay on this browser only.
- Export your share counts to a JSON file, and import that file later or on another browser.

Share counts are saved in the browser’s localStorage. Clearing the site’s data in the browser deletes them. The export button is the backup.

## What each file does

| File | What it is |
| --- | --- |
| `index.html` | The page structure: title, summary, months, holdings table, add-ticker form. |
| `styles.css` | Colours and layout, including the phone layout. |
| `app.js` | Loads the research file, does the multiplication, and saves share counts in the browser. |
| `data/dividends.json` | One entry per ticker: name, exchange, currency, whether it pays, how often, the latest amount, dates, and the months used on the calendar. |
| `README.md` | This guide. |

There is no build step and no server you have to install beyond the one-line Python command above. Nothing in the page calls an outside API.

## How to update the research

Edit `data/dividends.json` in a text editor, save, and refresh the browser.

Each ticker looks like this (Enbridge, shortened):

```json
{
  "ticker": "ENB.TO",
  "name": "Enbridge Inc.",
  "exchange": "TSX",
  "currency": "CAD",
  "pays": true,
  "frequency": "quarterly",
  "latest_amount": 1.0,
  "latest_ex_date": "2027-02-16",
  "latest_pay_date": "2027-03-01",
  "payments": [
    { "month": "2027-03", "amount": 1.0, "pay_date": "2027-03-01", "kind": "declared" }
  ],
  "source": "https://www.enbridge.com/media-center/news/details?id=123896",
  "as_of": "2026-12-08",
  "status": "verified",
  "notes": "Short explanation of where the number came from."
}
```

Fields you will touch most often:

- `latest_amount` is the most recent per-share figure, in `currency` (`CAD` or `USD`).
- `payments` is what the calendar draws. `month` must look like `2027-03`. `amount` is per share.
- `kind` is one of `paid`, `declared`, `projected`, `estimate`, `unverified`.
- `pays: false` and `"payments": []` means the row is grey and labelled “No distribution”.
- `status: "unverified"` means the current pay / no-pay picture could not be confirmed.
- `source` should be an `https://` link. The page only turns those into a clickable source.

Keep the file valid JSON (double quotes, no trailing commas). After you save, refresh the page.

Do not put share counts in this file. Those belong in the browser, or in the backup file from Export.

## How to back up share counts

1. Click **Export share counts**. Your browser downloads `dividend-shares-backup.json`.
2. Keep that file somewhere private. It is not part of this project unless you copy it in on purpose. Please don’t.
3. On another browser, open the page and click **Import share counts**.

Import replaces the share counts already saved in that browser.

## A note on privacy

This folder is meant to stay free of personal details. Please don’t add your name, email, account numbers, or real share counts to these files, to a commit, or to this README. The export file is the place for share counts, and it should stay on your own computer.

## Where the figures came from

The file was filled in on 8 December 2026 from issuer pages, fund documents, and dividend-history pages linked on each row. A few forward amounts are only a repeat of the last payment, because the next one was not declared yet. Those rows are marked.

Tickers with something still uncertain:

- **SILJ** usually pays once a year in late December, but the 2026 amount was not declared. The calendar repeats the December 2025 payment.
- **SGOV** pays every month and skips January (that distribution is paid in mid-December). The 23 December 2026 amount was not declared yet, so the page reuses the 4 December payment.
- **NNRG.TO** has paid cash on an irregular schedule. A large December 2026 Ninepoint figure is a reinvested capital gain, not cash, so it is not on the calendar. The January 2027 line is only a placeholder equal to the previous January cash payment.
- **DRAM** had no distribution on record. Its prospectus says it ordinarily pays income and capital gains once a year if there are any, so a late-December payment is still possible.
