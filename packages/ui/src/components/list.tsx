import type { ComponentProps } from "react"

export function List(props: ComponentProps<"ul">) {
  // oxlint-disable-next-line jsx-a11y/no-redundant-roles -- VoiceOver ignores a list without bullets unless it has the role
  return <ul role="list" {...props} />
}
