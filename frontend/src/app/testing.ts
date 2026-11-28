import type { ComponentFixture } from '@angular/core/testing';

// After a test answers a request, the page is up to date once the Promise behind it has resolved and the
// screen has refreshed: one turn of the event loop for the first, whenStable for the second.
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}
