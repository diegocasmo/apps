"use client"
import type { ComponentProps } from "react"
import { useFormStatus } from "react-dom"
import { Button } from "./button"

type Props = Omit<ComponentProps<typeof Button>, "disabled" | "focusableWhenDisabled" | "type">

export function SubmitButton(props: Props) {
  const { pending } = useFormStatus()
  // Browsers drop keyboard focus from a natively disabled button.
  return <Button {...props} type="submit" disabled={pending} focusableWhenDisabled />
}
