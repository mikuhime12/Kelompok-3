
import bcrypt from "bcrypt";

const password = "admin";
// const testpw = "$2b$10$WXpCzbNbQ.hbVY8Ri7PJQuIZvZ2PTeOOanw2UYS6PfWMj3lhx5HaW";

async function buatHash() {
    const salt = await bcrypt.genSalt(10);

    const hash = await bcrypt.hash(password, salt);
    const hasil  = await bcrypt.compare(password, hash);
    // const hasil = await bcrypt.compare(password, testpw);   // test password dalam bentuk hasing

    console.log("Password asli:", password);
    console.log("Password hash:", hash);
    console.log("Password benar/salah:", hasil);
    
}

buatHash();
