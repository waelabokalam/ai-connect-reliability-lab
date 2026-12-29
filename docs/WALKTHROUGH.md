# Guided demo in 60 seconds

**0–10 seconds** · Show the opening question and select **Investigate invoice**.

“The two printed amounts add up to 65,100. Would you approve it? This is a scripted offline investigation running through the AI Connect SDK.”

**10–23 seconds** · Point to the highlighted row, then choose **Drop the reply**.

“Two at 3,800 comes to 7,600. The invoice says 45,600. Validation already saved the mismatch locally. Let’s lose the reply right here, before the caller gets it.”

**23–36 seconds** · Point to the broken connection. Choose **Recover safely**.

“We know the tool finished. The caller only knows it has no answer. The invoice stays on hold. Watch the execution count while I retry.”

**36–48 seconds** · Watch the cache hits and the verified report.

“Two results came back and neither tool ran again. Twelve units would explain the amount, so a reviewer should check for a missing digit. We leave the invoice untouched.”

**48–60 seconds** · Choose **Inspect both attempts**.

“Same operation ID. The first reply was lost, and the second came from the ledger. This protection lasts for one run in this tab. Surviving a process crash would require durable storage.”

The demo drops the pending reply automatically after 25 seconds at the checkpoint. Recovery always waits for the reviewer. Select **Restart** to give the next person a fresh run.

# 90-second walkthrough

Select **Open full lab** and start in Offline with the default Arabic invoice. Keep the stream visible.

**0–15 seconds** · Point to the highlighted item.

“The printed totals balance at 65,100. But two at 3,800 is 7,600. The first line says 45,600. I want to know what a reviewer should check before trusting this document.”

**15–32 seconds** · Open the validation result, then show the investigation.

“The tool reports the mismatch. The investigator has to cite the original Arabic row and propose an explanation. Dividing the amount by the price gives twelve. A leading digit may be missing, but the price could also be wrong. The app verifies the math and leaves the original intact.”

**32–50 seconds** · Select Lost response and Run comparison.

“These are scripted sessions through the real AI Connect loop. Watch what happens when validation finishes but the reply disappears. The caller has no report and the invoice stays on hold.”

**50–66 seconds** · Choose Replay recovery and open Diagnostics.

“Both attempts show the same validation operation ID. The retry retrieved both results, so no tool executed twice. This guarantee lasts for this run. A production write would need a durable ledger.”

**66–80 seconds** · Close Diagnostics and open Guard evaluation.

“Our text detector missed three suspicious notes and flagged one harmless warehouse instruction. A separate rule now sends settlement requests to review. These examples show where the detector still needs work.”

**80–90 seconds** · Close the dialog and point to Live wallet and Recordings.

“Wallet mode measures only the selected account. A saved summary can replay without another model call. No simulated row ever enters the live comparison.”
