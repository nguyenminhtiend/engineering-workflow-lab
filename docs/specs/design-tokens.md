# Shared design tokens

Keep design tokens in the repository in Design Tokens Community Group (DTCG) JSON. Use those definitions to generate plain CSS for the web app and update Variables in a dedicated Figma Design file.

## Scope

- Migrate the existing page background, text, accent border, and page inset. Semantic tokens refer to named base colors and spacing values.
- Use the existing light and dark palettes. The browser follows the system color scheme. Figma variables use corresponding Light and Dark values and expose the same CSS custom property names in Dev Mode.
- Generate the web stylesheet and a Figma sync manifest from the same token definitions using the repository’s Node runtime. Apply Figma updates explicitly after reviewing token changes in Git.

## Acceptance

- CI rejects invalid references and outdated generated CSS.
- The web renders the existing colors in both system themes and preserves the rem-based page inset.
- Figma variables resolve to the same colors and spacing as the web. Verify the aliases and Web code syntax in the dedicated file.
