/*
   - Purpose: Exchange a D2L authorization code for access and refresh tokens

*/

require('dotenv').config();
const axios = require('axios');

const AUTHORIZATION_CODE = "ac.ca-central-1.ob54v1mvWFZc7hxyuee654tGOcoG0ADhXgbUnJuiNVM";

async function exchangeCodeForTokens() {
    const tokenEndpoint = "https://auth.brightspace.com/core/connect/token";

    const params = new URLSearchParams();
    params.append('grant_type', 'authorization_code');
    params.append('code', AUTHORIZATION_CODE);
    params.append('redirect_uri', process.env.D2L_REDIRECT_URI);
    params.append('client_id', process.env.D2L_CLIENT_ID);
    params.append('client_secret', process.env.D2L_CLIENT_SECRET);

    try {
        console.log("Exchanging authorization code for tokens...");
        const response = await axios.post(tokenEndpoint, params, {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });

        const { access_token, refresh_token } = response.data;

        console.log("\n✅ SUCCESS: Initial Refresh Token Acquired.");
        console.log("-----------------------------------------");
        console.log("ACCESS TOKEN (short-lived):", access_token);
        console.log("REFRESH TOKEN (long-lived):", refresh_token);
        console.log("-----------------------------------------");
        console.log("\n-> IMPORTANT: Paste the REFRESH TOKEN into your .env file.");

    } catch (error) {
        console.error("ERROR during token exchange:", error.response ? error.response.data : error.message);
    }
}

exchangeCodeForTokens();