// The "Waiting for you" panel in the right sidebar. It only shows the list and asks the worker to open a row.
// No build step: Orca strips the types and compiles the JSX when it loads the panel.
import {
  atom,
  Callout,
  EmptyState,
  env,
  Heading,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { pickLocale, problemText, t, type MessageId } from './i18n'
import type { Problem, WaitingItem } from './list'

const items = atom<WaitingItem[]>([])
/** What the worker could not read (the worker decides; the panel words it) */
const problems = atom<Problem[]>([])
/** Why the last move failed. Kept as an id so it is worded again if the language changes. */
type Notice = { id: MessageId; params?: Record<string, string> }
const notice = atom<Notice | null>(null)

async function open(item: WaitingItem): Promise<void> {
  try {
    const { focused, reason } = await plugin.request('waiting.open', { key: item.key })
    if (focused) set(notice, null)
    else if (reason === 'remote')
      set(notice, { id: 'moveRemote', params: { machine: item.machine, project: item.project, session: item.session } })
    else if (reason === 'gone') set(notice, { id: 'moveGone' })
    else set(notice, { id: 'moveFailed' })
  } catch {
    set(notice, { id: 'moveFailed' })
  }
}

/** Called once before the first render. Whatever is added here is removed when the panel closes. */
export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('waiting.changed', (payload) => {
      set(items, payload.items)
      set(problems, payload.problems)
    })
  )
  void plugin.request('waiting.list').then((answer) => {
    set(items, answer.items)
    set(problems, answer.problems)
  })
  // Orca's UI language, so the worker can word the status bar. A failure only means the OS-language guess stays.
  void plugin.request('locale.set', { locale: env.locale }).catch(() => undefined)
}

export default function Panel() {
  const locale = pickLocale(env.locale)
  const list = read(items)
  const notices = read(problems)
  const message = read(notice)
  return (
    <Stack gap="md">
      <Heading level={2}>{t(locale, 'heading', { count: list.length })}</Heading>
      {notices.map((problem) => (
        <Callout tone="warning">{problemText(locale, problem)}</Callout>
      ))}
      {message ? <Callout tone="warning">{t(locale, message.id, message.params)}</Callout> : null}
      {list.length === 0 ? (
        <EmptyState title={t(locale, 'empty')} icon="check" />
      ) : (
        <List label={t(locale, 'listLabel')}>
          {list.map((item) => (
            <ListItem
              title={`${item.project || t(locale, 'unknownProject')} / ${item.session || t(locale, 'unknownSession')}`}
              description={item.question || undefined}
              icon="bell"
              onPress={() => void open(item)}
            >
              <Row gap="sm">
                <Text muted size="xs">
                  {item.machine || t(locale, 'thisMac')}
                </Text>
                <RelativeTime at={item.since} muted />
              </Row>
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  )
}
