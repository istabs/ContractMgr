# Alerts

Which reminders reach you, when, and what to do so that none is missed. ContractMgr sends nothing through a server: your browser and, if you want it, your calendar program do the reminding. Since 1.15.0, in a folder that keeps [tasks](Tasks.md); the text is that of TABS, adapted.

| State of ContractMgr | What you get |
|---|---|
| Open, and you are looking at it | a message in the page, a number on the bell in the header and at the start of the tab's title |
| Open behind other windows, in another tab or minimised | a notification of the system with **Open** and **Snooze**, once you have allowed it, and a number on the icon of the installed application |
| Closed, installed in Chrome or Edge | what came due, when the browser decides to look: hours apart, or not at all |
| Closed, anywhere | the alarms of the calendar file, in your calendar program |

**For something that must not be missed, use the calendar file.** With ContractMgr closed nothing else is certain, and on an iPhone nothing else reaches you.

## Allow notifications

1. Press the bell in the header, then **Allow notifications…** and accept what the browser asks.
2. Press **Show a test notification**. If nothing shows, the system is keeping the notifications of the browser off or silent: on a Mac, *System Settings › Notifications*; on Windows, *Settings › System › Notifications*.

This needs ContractMgr opened from an address (`npm start`, or a site with https). Opened by double click on `index.html`, it reminds only in the page.

## The Alerts page

- The first table has the reminders that wait for you: the last one of each task. One stays there until you complete the task, change its date or reminder, put it off (**10 min**, **1 hour**, **Tomorrow**) or **Dismiss** it. Opening the task does not remove it.
- **Tomorrow** is at the hour the folder gives in the file `tasks/tasks.toml` (`remind_at`).
- **Coming** lists the next ones.
- None of this changes the tasks: what you put off or dismiss is noted in this browser only, and other people and your other devices are not affected.

## Which reminders you get

- Each reminder of an open task that is yours or nobody's. Under **On this device** you can choose only yours, or everybody's. While *Who am I?* has no answer you get those of every task.
- A task with a due date and no reminder of its own reminds as the folder says in `tasks/tasks.toml` (`remind_before`), or as you choose for this device.
- Each is shown once on each device, and again if you put it off. If several of one task passed while ContractMgr was closed you see the last one. More than three at once come as one notification.
- What came before you first opened the folder on this device is not shown; neither is what came before another [tasks folder](Tasks.md#a-folder-of-their-own) was connected.
- A todo [moved to a task](Tasks.md) keeps the day it was written, so one that is due soon can remind you as soon as it is moved.
- The number on the icon counts tasks overdue and due today. It stays as it was while ContractMgr is closed.

## How punctual it is

With ContractMgr open, a reminder comes at its moment. While its window is hidden it does not read the folder again: what others change meanwhile is known when you go back to it, so a task completed elsewhere may still remind you, and one added elsewhere may not.

A task added after the moment its reminder would have come reminds once, when it is due: with a reminder 1 day before for tasks that have none, one added today at 10:00 for tomorrow at 09:00 reminds tomorrow at 09:00. If only some of its reminders had already passed, the others come as you set them. A task added when its due moment has passed gives no reminder; it shows as overdue. The calendar file does not do this: it has the reminders as they are written.

A reminder at a moment, in a task that repeats, keeps its time of day; if that time does not exist on one of the dates (the night the clock goes forward), it moves one hour later and stays there.

In a tab that has been in the background for some minutes, browsers slow the clock and it can come up to a minute late. A browser that saves memory or battery can put such a tab to sleep: then the reminder comes when you go back to it.

## The calendar file

**Download** gives `tasks.ics`, to import into a calendar program. **Save in the data folder** (editors and administrators) writes `tasks/calendar.ics` with the tasks of everybody, for programs that read a file from the shared folder.

- It holds the open tasks with a due date, as events (all day when there is no time) or as to-dos.
- A task that repeats from its due date repeats in the calendar on the same dates. One that repeats from its completion shows only the date it has now, and so do all to-dos.
- A reminder at a moment comes, for a task that repeats, as long before each date.
- It is not written to the folder while a file it needs is not understood (*Problems* says which).
- The file is a picture of the tasks when it was made. Make it again after the tasks change: a task completed later stays in the calendar until then.
- Some programs, Google Calendar among them, may leave out the alarms of an imported file and use their own.
- The alarm of a task without a due time can come one hour early or late on a day when the clock changes.

## Which folder

The reminders are those of the folder that holds the tasks: the data folder, or the [tasks folder](Tasks.md#a-folder-of-their-own) when it is another one, with you as the person there with your reference (when nobody there has it, the reminders of every task come). The calendar file is saved in that folder. Disconnecting a tasks folder, or connecting another, also removes what the browser kept for reminding with the application closed and closes the notifications of the folder before; what you had dismissed or put off there is forgotten, your choices under **On this device** stay.

What the browser keeps for alerts is ContractMgr's own: a TABS published at the same address has its own, and neither shows the other's reminders.
