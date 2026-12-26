/** Names and tooltips of the /notes views, in the reader's language. */
import type { Messages } from "../i18n"
import type { NotesPrimaryView } from "./urlState"

export function notesViewLabels(messages: Messages): Record<NotesPrimaryView, string> {
  return {
    timeline: messages["notesView.timeline"],
    journal: messages["notesView.journal"],
    people: messages["notesView.people"],
    goals: messages["notesView.goals"],
    tasks: messages["notesView.tasks"],
    calendar: messages["notesView.calendar"],
    life: messages["life.navLabel"],
    attachments: messages["notesView.attachments"],
    trash: messages["notesView.trash"],
    assistant: messages["notesView.assistant"],
    inbox: messages["notesView.inbox"],
    habits: messages["notesView.habits"],
    money: messages["notesView.money"],
  }
}

export function notesViewTitles(messages: Messages): Record<NotesPrimaryView, string> {
  return {
    timeline: messages["notesView.timeline.title"],
    journal: messages["notesView.journal.title"],
    people: messages["notesView.people.title"],
    goals: messages["notesView.goals.title"],
    tasks: messages["notesView.tasks.title"],
    calendar: messages["notesView.calendar.title"],
    life: messages["notesView.life.title"],
    attachments: messages["notesView.attachments.title"],
    trash: messages["notesView.trash.title"],
    assistant: messages["notesView.assistant.title"],
    inbox: messages["notesView.inbox.title"],
    habits: messages["notesView.habits.title"],
    money: messages["notesView.money.title"],
  }
}
