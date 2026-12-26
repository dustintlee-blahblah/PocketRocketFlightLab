/* space-marching axisymmetric Euler solver. usage: m shape f M N beta [tail_len] [print]  ; diameter=1 */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define g 1.4
#define NM 1300
double f,M,H,mu,KK; char sh[20]; double Rm=.5; int n;
double pK=1;
double LF,RA=.4,LN=3,LC=3;double rr(double x){double u=x/LN;if(u<1)return RA*(2*u-u*u);if(x<LN+LC)return RA;if(x<LN+LC+LF)return RA+(Rm-RA)*(x-LN-LC)/LF;return Rm; u=x/f;
 if(!strcmp(sh,"cone"))return Rm*u;
 if(!strcmp(sh,"parab"))return Rm*(2*u-pK*u*u)/(2-pK);
 if(!strcmp(sh,"ogive")){double R=(Rm*Rm+f*f)/(2*Rm);return sqrt(R*R-(f-x)*(f-x))+Rm-R;}
 if(!strcmp(sh,"p75"))return Rm*pow(u,.75);
 double t=acos(1-2*u),C=!strcmp(sh,"vk")?0:1./3; return Rm*sqrt(fmax(0,(t-sin(2*t)/2+C*pow(sin(t),3))/M_PI));}
double dr(double x){ if(x>=f)return 0; if(x>LN&&x<LN+LC)return 0;if(x>=LN+LC)return (Rm-RA)/LF;double h=1e-5*x; if(x+h>f)return (rr(f)-rr(f-h))/h; return (rr(x+h)-rr(x-h))/(2*h);}
double eta[NM],rf[NM],s[NM],w[4][NM],dl[4][NM],R1[3][NM],R2[3][NM],U[3][NM],U1[3][NM],F[3][NM];
void faces(double x){double rb=rr(x),d=dr(x);for(int j=0;j<=n;j++){rf[j]=rb+eta[j]*KK*x;s[j]=d+eta[j]*KK;}}
void sp(double*q,double*a,double*b){double r=q[0],u=q[1],v=q[2],p=q[3],c2=g*p/r,q2=u*u+v*v,rt=sqrt(fmax(q2-c2,1e-12)*c2),D=fmax(u*u-c2,1e-4*c2);*a=(u*v-rt)/D;*b=(u*v+rt)/D;}
double pwall,lamh; 
void rhs(double U[3][NM],double x,double R[3][NM]){
 faces(x);
 for(int j=0;j<n;j++){double A=(rf[j+1]*rf[j+1]-rf[j]*rf[j])/2,m=U[0][j]/A,P=U[1][j]/A,v=U[2][j]/U[0][j];
  double a=(g+1)/(2*g),b=-P/m,c=(g-1)/g*(H-v*v/2),u=(-b+sqrt(fmax(b*b-4*a*c,0)))/(2*a);
  w[0][j]=m/u;w[1][j]=u;w[2][j]=v;w[3][j]=P-m*u;}
 for(int k=0;k<4;k++){dl[k][0]=w[k][1]-w[k][0];dl[k][n-1]=0;for(int j=1;j<n-1;j++){double a=w[k][j]-w[k][j-1],b=w[k][j+1]-w[k][j];dl[k][j]=a*b>0?2*a*b/(a+b):0;}}
 double L=1e-9,hm=1e9;
 for(int j=1;j<n;j++){double a[4],b[4],l1,l2,q1,q2,sf=s[j];for(int k=0;k<4;k++){a[k]=w[k][j-1]+dl[k][j-1]/2;b[k]=w[k][j]-dl[k][j]/2;}
  sp(a,&l1,&l2);sp(b,&q1,&q2);double S=fmin(fmin(l1,q1)-sf,-1e-9),T=fmax(fmax(l2,q2)-sf,1e-9);
  double ka=a[0]*(a[2]-sf*a[1]),kb=b[0]*(b[2]-sf*b[1]);
  double fa[3]={ka,ka*a[1]-sf*a[3],ka*a[2]+a[3]},fb[3]={kb,kb*b[1]-sf*b[3],kb*b[2]+b[3]};
  double ua[3]={a[0]*a[1],a[0]*a[1]*a[1]+a[3],a[0]*a[1]*a[2]},ub[3]={b[0]*b[1],b[0]*b[1]*b[1]+b[3],b[0]*b[1]*b[2]};
  for(int k=0;k<3;k++)F[k][j]=(T*fa[k]-S*fb[k]+S*T*(ub[k]-ua[k]))/(T-S);
  hm=fmin(hm,fmin(rf[j+1]-rf[j],rf[j]-rf[j-1])/fmax(-S,T));}
 double r=w[0][0]-dl[0][0]/2,u=w[1][0]-dl[1][0]/2,v=w[2][0]-dl[2][0]/2,p=w[3][0]-dl[3][0]/2,th=atan(s[0])-atan2(v,u),M2=(u*u+v*v)*r/(g*p);
 double pw=p*(1+g*M2/sqrt(fmax(M2-1,.05))*th);
 F[0][0]=0;F[1][0]=-s[0]*pw;F[2][0]=pw;double so=s[n];F[0][n]=-so*M;F[1][n]=-so*M*M-so/g;F[2][n]=1/g;
 for(int j=0;j<n;j++){for(int k=0;k<3;k++)R[k][j]=rf[j]*F[k][j]-rf[j+1]*F[k][j+1];R[2][j]+=w[3][j]*(rf[j+1]-rf[j]);}
 pwall=pw;lamh=hm;}
int main(int c,char**v){RA=atof(v[1]);LF=(Rm-RA)/tan(atof(v[2])*M_PI/180);LC=atof(v[10]);f=LN+LC+LF;M=atof(v[3]);n=atoi(v[4]);double be=atof(v[5]),tail=c>6?atof(v[6]):0;int pr=c>7?atoi(v[7]):0;if(c>8)pK=atof(v[8]);
 double x0f=c>9?atof(v[9]):1e-3;
 H=1/(g-1)+M*M/2;mu=asin(1/M);double x=x0f*f;KK=fmax(1.15*tan(mu),tan(mu)+2*rr(x)/x);
 for(int j=0;j<=n;j++)eta[j]=(exp(be*j/n)-1)/(exp(be)-1);
 faces(x);for(int j=0;j<n;j++){double A=(rf[j+1]*rf[j+1]-rf[j]*rf[j])/2;U[0][j]=M*A;U[1][j]=(M*M+1/g)*A;U[2][j]=0;}
 double D=0,q=M*M/2,E=f+tail,np=0;long st=0;
 while(x<E-1e-10){rhs(U,x,R1);double p1=pwall,dx=fmin(.4*lamh,fmin(E-x,E/300));if(x<LN+LC-1e-9)dx=fmin(dx,LN+LC-x);else if(x<f-1e-10)dx=fmin(dx,f-x);
  for(int k=0;k<3;k++)for(int j=0;j<n;j++)U1[k][j]=U[k][j]+dx*R1[k][j];
  rhs(U1,x+dx,R2);for(int k=0;k<3;k++)for(int j=0;j<n;j++)U[k][j]=.5*(U[k][j]+U1[k][j]+dx*R2[k][j]);
  double cp=((p1+pwall)/2-1/g)/q;if(x>=LN+LC-1e-9&&x<f-1e-10)D+=cp*(rr(x+dx)*rr(x+dx)-rr(x)*rr(x))/(Rm*Rm);
  if(pr&&x>=np){printf("%.4f %.5f\n",x/f,(p1-1/g)/q);np+=E/pr;}
  x+=dx;st++;if(!(D==D)){printf("nan at x/f=%g\n",x/f);return 1;}}
 D/=(1-RA*RA/Rm/Rm);printf("CD %.5f steps %ld\n",D,st);}
