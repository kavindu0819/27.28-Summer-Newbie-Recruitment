# AIESEC in CS recruitment dashboard

Shows this summer's sign ups and newbie task answers beside last summer's. Updates every hour.

## How it works

1. A Google Apps Script (`apps-script/`) runs every hour as the owner's account. It reads the sign up sheet and both newbie task sheets with view only permission, removes tests and repeats, and saves totals to one file in the owner's Drive.
2. A small function on Vercel (`api/totals.js`) asks the script for those totals and checks they are only totals.
3. The page (`public/`) draws them.

Cleaning rules for sign ups are in `Core.js`, and for the newbie task in `Task.js`. A sign up counts as "did the task" when the same email or phone number is on a task answer. If a task sheet cannot be opened, the sign ups still update and the last task numbers stay.

Names, emails, phone numbers, birthdays, "why" answers and task PDFs never leave Google. Do not add sheet exports to this repository.

## On your laptop

    npm test        checks the cleaning rules
    npm run dev     opens the page with made up numbers at http://localhost:3000

## Common changes

| To | Do this |
|---|---|
| Change the intake dates, meetup dates or tab name | Edit `apps-script/Settings.js`, then push it to both Google (`npx "@google/clasp" push`) and GitHub |
| Add this summer's marketing posts | Add lines to `marketing.current` in `apps-script/Settings.js` and pictures to `public/posts`, then push to both |
| Change a task deadline or the time to start counting | Edit `task` in `apps-script/Settings.js`, then push to both |
| Record when registrations open or close | Edit `periods` in `apps-script/Settings.js`, then push to both |
| Stop the hourly updates | Run `stopUpdates` in the Apps Script editor |
| Start them again | Run `setup` |
| See if the timer is running | Run `status` |
| Check the cleaning against known totals | Run `checkNumbers` |
| Take the page offline | Delete or pause the project in Vercel |
| Cut off the data completely | In Apps Script: Deploy, Manage deployments, Archive |

Answers the script did not recognise are listed in a private file in the owner's Drive called "AIESEC CS answers to check (private)".
