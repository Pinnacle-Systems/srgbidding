module.exports = {
  content: ["./src/**/*.{html,js,jsx}"],
  theme: {
    // fontFamily: {
    //   Poppins: ['Poppins', 'Arial', 'sans-serif'],
    // },
    extend: {
      colors: {
        // Bid editor theme: primary #2159E2 with mild tints and a bold (dark) shade
        bid: {
          DEFAULT: "#2159E2",
          dark: "#1A47B8",
          50: "#F3F7FE",
          100: "#E4ECFD",
          200: "#C8D8F8",
          300: "#9DB8F1",
        },
      },
    },
  },
  plugins: [],
};
