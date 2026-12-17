import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { SignIn } from "./sign-in";

test("offers only sign-in when signed out", () => {
  render(<SignIn email={undefined} />);
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Sign in with Google",
  ]);
});

test("shows who is signed in and offers only sign-out", () => {
  render(<SignIn email="a@example.com" />);
  expect(screen.getByText(/Signed in as a@example.com/)).toBeTruthy();
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Sign out"]);
});
