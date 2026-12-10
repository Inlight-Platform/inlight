import React from 'react';

export function FacilitiesDisclaimer() {
  return (
    <section className="mb-6 rounded-lg border border-border bg-muted/30 p-4 text-left text-sm space-y-3" aria-labelledby="facilities-disclaimer-title">
      <h3 id="facilities-disclaimer-title" className="font-semibold">Respect for Facilities &amp; Equipment.</h3>
      <p>By joining a school community on Inlight, you agree to treat every university, college and program you connect with respectfully, including their spaces, property and policies.</p>
      <ul className="list-disc space-y-2 pl-5 text-xs text-muted-foreground">
        <li><strong>Use only your own equipment.</strong> Don't use, borrow or take cameras, lighting, sound gear, instruments, studio spaces or any other equipment that isn't yours unless the owner or institution has given you clear permission.</li>
        <li><strong>Follow each school's rules.</strong> When you're on another campus or in another program's space, follow its policies, booking procedures and access rules.</li>
        <li><strong>Leave spaces as you found them.</strong> Clean up, report any damage right away and respect other people's work and belongings.</li>
        <li><strong>Ask first.</strong> If you aren't sure whether you can use something, don't use it until you've asked.</li>
      </ul>
    </section>
  );
}
