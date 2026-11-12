import net from 'node:net';
const server=net.createServer(client=>{const upstream=net.connect({host:'host.docker.internal',port:Number(process.env.RELAY_PORT)});client.pipe(upstream).pipe(client);client.on('error',()=>upstream.destroy());upstream.on('error',()=>client.destroy());client.on('close',()=>upstream.destroy());upstream.on('close',()=>client.destroy());});server.listen(8787,'0.0.0.0');
