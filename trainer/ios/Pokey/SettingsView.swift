import SwiftUI
import UniformTypeIdentifiers

/// What belongs to the phone and not to the page: copies of the history, the Claude key and the server.
struct SettingsView: View {
    enum Change { case key, other }

    let page: Page
    var done: (Change?) -> Void = { _ in }

    @State private var change: Change?
    @State private var copy: Copy?
    @State private var saving = false
    @State private var picking = false
    @State private var said: String?
    @State private var key = ""
    @State private var hasKey = false
    @State private var limit = 5.0
    @State private var address = ""

    var body: some View {
        NavigationStack {
            Form {
                history
                tutor
                server
            }
            .navigationTitle("Phone settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { done(change) } } }
        }
        .onAppear {
            hasKey = page.tutor.ready
            limit = page.tutor.spending.limit
            address = page.server?.absoluteString ?? ""
        }
        .fileExporter(isPresented: $saving, document: copy, contentType: .json, defaultFilename: "Pokey \(Date().formatted(.iso8601.year().month().day()))") {
            if case .success = $0 { said = "The copy is saved." }
            if case .failure(let e) = $0 { said = e.localizedDescription }
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.json, .plainText]) { result in
            do {
                let url = try result.get()
                let mine = url.startAccessingSecurityScopedResource()
                defer { if mine { url.stopAccessingSecurityScopedResource() } }
                add(try Data(contentsOf: url))
            } catch { said = error.localizedDescription }
        }
        .alert(said ?? "", isPresented: Binding(get: { said != nil }, set: { if !$0 { said = nil } })) { Button("OK") {} }
    }

    private var history: some View {
        Section {
            Button("Save a copy") {
                do {
                    copy = Copy(data: try page.history.copyOut())
                    saving = true
                } catch { said = error.localizedDescription }
            }
            Button("Add a copy from a file") { picking = true }
            PasteButton(payloadType: String.self) { texts in
                DispatchQueue.main.async { add(Data(texts.joined().utf8)) }
            }
        } header: { Text("Your history") } footer: {
            Text("It is kept in this app and in your phone's backup. Deleting the app deletes it.\n\nAdding a copy deletes nothing. Of anything that is on both sides the newer version stays, and best runs, finished lessons, notes and today's session count from both. To bring your history from the web version, open More there, choose Copy my data, and paste it here or save it as a text file first.")
        }
    }

    private var tutor: some View {
        Section {
            if hasKey {
                LabeledContent("Claude key", value: "On this phone")
                Picker("Stop each month at", selection: $limit) {
                    ForEach([2.0, 5, 10, 20, 50], id: \.self) { Text("About $\(Int($0))").tag($0) }
                    Text("No limit").tag(0.0)
                }
                .onChange(of: limit) {
                    page.tutor.spending.limit = limit
                    if change == nil { change = .other }
                }
                LabeledContent("Used this month", value: "About \(page.tutor.spending.dollars.formatted(.currency(code: "USD")))")
                Button("Remove the key", role: .destructive) { save(nil) }
            } else {
                SecureField("Claude API key", text: $key)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("Save the key") { save(key.trimmingCharacters(in: .whitespacesAndNewlines)) }
                    .disabled(key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            Link("Keys and billing in the Claude Console", destination: URL(string: "https://platform.claude.com/settings/keys")!)
        } header: { Text("Chat with the tutor") } footer: {
            Text("The solver's explanations work without this. Chatting needs a key, and **every question is billed to you**, to the Claude Console account the key belongs to. A claude.ai plan does not pay for it by itself.\n\nQuestions go to Claude Opus 5.6 with your hand, the solver's numbers and the chat. Listed in December 2026 at $4 for a million tokens read and $20 for a million written. The amounts here are estimates; the Console has the real ones. Anthropic keeps requests to this model for 30 days.\n\nThe key stays in this phone's Keychain and is sent only to api.anthropic.com. With a new key the tutor speaks only when asked, unless you chose otherwise under More.")
        }
    }

    private var server: some View {
        Section {
            TextField("https://pokey.example.com", text: $address)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.URL)
            Button(address.isEmpty ? "Use no server" : "Use this server") {
                if address.isEmpty { page.server = nil } else {
                    switch Api.server(from: address) {
                    case .success(let u):
                        page.server = u
                        address = u.absoluteString
                        said = "Set. Sign in on the More screen after you tap Done."
                    case .failure(let e):
                        said = e.words
                        return
                    }
                }
                change = change ?? .other
            }
            .disabled(address == page.server?.absoluteString ?? "")
        } header: { Text("Your own server") } footer: {
            Text("Only if you run the trainer's server yourself. It keeps your history in step between devices, and its tutor works without a key on this phone.")
        }
    }

    private func save(_ new: String?) {
        do {
            try page.tutor.keep(new)
            key = ""
            hasKey = new != nil
            change = new == nil ? .other : .key
        } catch { said = "The Keychain did not take the change. \(error.localizedDescription)" }
    }
    private func add(_ data: Data) {
        do {
            let r = try page.history.copyIn(data)
            said = r.taken == 0 ? "Everything in that copy is already here." : "Added \(r.taken) records. \(r.kept) were already here or newer."
            if r.taken > 0, change == nil { change = .other }
        } catch { said = error.localizedDescription }
    }
}

/// The copy as a file for the Files app.
struct Copy: FileDocument {
    static let readableContentTypes: [UTType] = [.json]
    let data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}
