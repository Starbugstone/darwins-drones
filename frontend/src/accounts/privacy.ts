const fields = ['DOMAIN', 'WHO', 'CONTACT', 'AUTHORITY', 'HOST', 'HOST ADDRESS', 'COUNTRY', 'BACKUP COUNTRY', 'VISIT LOGS', 'EMAIL LOGS',
  'BACKUPS', 'RETURNED EMAILS', 'CONTACT EMAILS', 'DATE']

// Include only the two player sections. Neither review notes nor other environment variables belong in the game.
export function privacy(draft: string, env: Record<string, string>) {
  const age = Number(env.PRIVACY_MINIMUM_AGE ?? 0)
  if (!Number.isInteger(age) || age < 0 || age > 120) throw new Error('Invalid PRIVACY_MINIMUM_AGE')
  function section(title: string, fr: boolean) {
    const source = draft.split('\n## ' + title + '\n')[1]?.split('\n## ')[0]
    if (!source) throw new Error('Missing privacy text for ' + title)
    return source.trim().replaceAll('**', '').replace(/\[([A-Z ]+)\]/g, (original, field) => {
      if (field === 'AGE') {
        if (fr) return age ? 'Il faut avoir au moins ' + age + ' ans pour avoir un compte.' : 'Il n’y a pas d’âge minimum pour avoir un compte.'
        return age ? 'You must be at least ' + age + ' to have an account.' : 'There is no minimum age for an account.'
      }
      if (!fields.includes(field)) throw new Error('Unknown privacy field ' + field)
      return env['PRIVACY_' + field.replaceAll(' ', '_')]?.trim() || original
    })
  }
  return { en: section('English', false), fr: section('Français', true) }
}
