// LAS 1.4 (point format 6) on stdin -> five pictures of 1600 x 1600 cells (1.5625 ft): highest building point, highest leaf, lowest ground, highest unlabeled point (int16, 0.1 ft), number of building points (uint8).
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>
#define N 1600
static int16_t P[4][N*N]; static uint8_t C[N*N];
static int full(unsigned char*b,size_t n){return fread(b,1,n,stdin)==n;}
int main(int c,char**v){
  double x0=atof(v[1]),y0=atof(v[2]); unsigned char h[4096]; if(!full(h,375)||memcmp(h,"LASF",4))return 2;
  uint32_t off; memcpy(&off,h+96,4); uint16_t len; memcpy(&len,h+105,2); if(h[104]!=6)return 3; uint64_t n; memcpy(&n,h+247,8); double s[3],o[3]; memcpy(s,h+131,24); memcpy(o,h+155,24);
  for(uint32_t k=375;k<off;){unsigned char t; if(!full(&t,1))return 4;k++;}
  for(int i=0;i<N*N;i++){P[0][i]=P[1][i]=P[3][i]=-32000;P[2][i]=32000;}
  size_t per=20000; unsigned char*b=malloc(per*len); uint64_t got=0; double k=N/2500.0;
  while(got<n){size_t m=n-got<per?n-got:per; size_t r=fread(b,len,m,stdin); if(!r)break; got+=r;
    for(size_t i=0;i<r;i++){unsigned char*p=b+i*len; int32_t q[3]; memcpy(q,p,12); int cl=p[16]; int w=cl==6?0:(cl>=3&&cl<=5)?1:(cl==2||cl==8||cl==9)?2:cl==1?3:-1; if(w<0)continue;
      double x=q[0]*s[0]+o[0]-x0,y=q[1]*s[1]+o[1]-y0; if(x<0||y<0||x>=2500||y>=2500)continue; int a=(int)(y*k)*N+(int)(x*k); double z=(q[2]*s[2]+o[2])*10; if(z<-31000)z=-31000; if(z>31000)z=31000; int16_t t=(int16_t)lrint(z);
      if(w==2){if(t<P[2][a])P[2][a]=t;}else if(t>P[w][a])P[w][a]=t; if(!w&&C[a]<255)C[a]++;}}
  if(got<n)return 5;
  for(int i=0;i<N*N;i++)if(P[2][i]==32000)P[2][i]=-32000;
  fwrite(P,1,sizeof P,stdout);fwrite(C,1,sizeof C,stdout);return 0;}
