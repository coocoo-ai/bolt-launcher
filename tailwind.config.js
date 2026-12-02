/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/*.tsx',
    './src/renderer/src/components/**/*.tsx',
    './src/renderer/src/pages/**/*.tsx'
  ],
  theme: {
    extend: {
      colors: {
        ink: '#171510',
        panel: '#211c15',
        raised: '#2c251b',
        line: '#4b3b27',
        snow: '#f1e6d1',
        mute: '#b3a080',
        accent: '#d58a45',
        brass: '#d7b36a',
        copper: '#a95836',
        steel: '#77766e'
      },
      fontFamily: {
        display: ['"Chakra Petch"', 'sans-serif'],
        body: ['"DM Sans"', 'sans-serif']
      }
    }
  },
  plugins: []
}
