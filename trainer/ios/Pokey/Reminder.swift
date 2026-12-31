import Foundation
import UserNotifications

/// One quiet reminder a day, only for a player who has asked for it. Planned by the phone itself: two weeks of single reminders,
/// planned afresh each time the app is left, so that a day whose session is done has none.
enum Reminder {
    private static let notes = UserDefaults.standard, front = "daily-"

    static var on: Bool {
        get { notes.bool(forKey: "remind") }
        set { notes.set(newValue, forKey: "remind") }
    }
    /// Minutes after midnight; seven in the evening until chosen.
    private static var minutes: Int { notes.object(forKey: "remindAt") as? Int ?? 19 * 60 }
    static var time: Date {
        get { Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: Date()) ?? Date() }
        set {
            let c = Calendar.current.dateComponents([.hour, .minute], from: newValue)
            notes.set((c.hour ?? 19) * 60 + (c.minute ?? 0), forKey: "remindAt")
        }
    }

    static func ask(_ done: @escaping (Bool) -> Void) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { yes, _ in DispatchQueue.main.async { done(yes) } }
    }

    static func plan(_ history: History) {
        let center = UNUserNotificationCenter.current()
        let names = (0..<14).map { front + String($0) }
        center.removePendingNotificationRequests(withIdentifiers: names)
        guard on else { return }
        let cal = Calendar(identifier: .gregorian), now = Date()
        for (i, name) in names.enumerated() {
            guard let day = cal.date(byAdding: .day, value: i, to: now) else { continue }
            var c = cal.dateComponents([.year, .month, .day], from: day)
            if i == 0, history.doneToday(String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)) { continue }
            c.calendar = cal
            c.hour = minutes / 60
            c.minute = minutes % 60
            guard let at = c.date, at > now else { continue }
            let words = UNMutableNotificationContent()
            words.title = "Today's session"
            words.body = "A few hands are ready for you."
            words.sound = .default
            center.add(UNNotificationRequest(identifier: name, content: words, trigger: UNCalendarNotificationTrigger(dateMatching: c, repeats: false)))
        }
    }
}
