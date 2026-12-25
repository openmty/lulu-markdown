import {createCipheriv,createDecipheriv,randomBytes,randomUUID,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const derive=promisify(scrypt);
const prefix=kind=>Buffer.from('Lulu MD backup/1/'+kind+'\n');
export const textLimit=256*1024**2;
const jsonLimit=32*1024**2;
const invalid='备份密码错误或文件损坏';
export function validate(ok) {
  if(!ok)throw Error(invalid);
}
async function keyFor(password,salt) {
  if(typeof password!=='string'||password.length<8||password.length>1024)throw Error('备份密码至少需要 8 个字符');
  return derive(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024**2});
}

// A fresh salt derives a different key for each file. Authenticate each
// ordered record independently so a multi-GB history never has to fit in RAM.
function recordCipher(key,index,kind,decrypt) {
  const nonce=Buffer.alloc(12);
  nonce.writeBigUInt64BE(BigInt(index),4);
  const create=decrypt?createDecipheriv:createCipheriv;
  const cipher=create('aes-256-gcm',key,nonce);
  cipher.setAAD(prefix(kind));
  return cipher;
}
export async function writeBundle(file,kind,password,produce) {
  const salt=randomBytes(32),key=await keyFor(password,salt);
  const temp=path.join(path.dirname(file),'.lulu-'+randomUUID()+'.tmp');
  let fd,index=0;
  function write(bytes) {
    let pos=0;
    while(pos<bytes.length) {
      const n=fs.writeSync(fd,bytes,pos,bytes.length-pos);
      if(!n)throw Error('备份写入失败');
      pos+=n;
    }
  }
  try {
    fd=fs.openSync(temp,'wx',0o600);
    write(prefix(kind));write(salt);
    const result=produce(value=>{
      const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));
      if(bytes.length>(Buffer.isBuffer(value)?textLimit:jsonLimit))throw Error('备份记录过大');
      const cipher=recordCipher(key,index++,kind,false);
      const length=Buffer.alloc(4);
      length.writeUInt32BE(bytes.length);
      write(length);write(cipher.update(bytes));write(cipher.final());write(cipher.getAuthTag());
    });
    fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    fs.renameSync(temp,file);
    return result;
  } catch(e) {
    if(fd!==undefined)fs.closeSync(fd);
    try {fs.unlinkSync(temp);} catch {}
    throw e;
  } finally {key.fill(0);}
}

export async function readBundle(file,kind,password,consume) {
  const fd=fs.openSync(file,'r');
  let key,index=0,position=0;
  try {
    const size=fs.fstatSync(fd).size;
    function read(n) {
      validate(position+n<=size);
      const b=Buffer.allocUnsafe(n);
      let done=0;
      while(done<n) {
        const bytes=fs.readSync(fd,b,done,n-done,null);
        validate(bytes>0);
        done+=bytes;
      }
      position+=n;
      return b;
    }
    validate(read(prefix(kind).length).equals(prefix(kind)));
    const salt=read(32);
    key=await keyFor(password,salt);
    function bytes(max=textLimit) {
      const length=read(4).readUInt32BE();
      validate(length<=max);
      const cipher=recordCipher(key,index++,kind,true);
      const data=cipher.update(read(length));
      cipher.setAuthTag(read(16));
      try {cipher.final();} catch {throw Error(invalid);}
      return data;
    }
    function json() {
      const body=bytes(jsonLimit);
      try {return JSON.parse(body.toString());} catch {throw Error(invalid);}
    }
    return consume({bytes,json,token:salt.toString('hex'),end:()=>validate(position===size)});
  } finally {key?.fill(0);fs.closeSync(fd);}
}
